SDH.addTopic({
  id: 'service-mesh',
  track: 'architecture',
  kind: 'concept',
  title: 'Service Mesh',
  subtitle: 'Move mTLS, retries, timeouts and traffic shifting out of application code and into a fleet of proxies configured from one place.',
  level: 3,
  minutes: 30,
  importance: 1,
  tags: ['service-mesh', 'istio', 'linkerd', 'envoy', 'mtls', 'sidecar', 'traffic-management', 'kubernetes'],
  prereqs: ['microservice-patterns', 'proxies', 'service-discovery'],
  related: ['api-gateway', 'https-tls', 'circuit-breaker-bulkhead', 'retries-backoff-jitter', 'timeouts-load-shedding', 'deployment-strategies', 'observability', 'authn-authz', 'grpc-protobuf', 'monolith-vs-microservices'],
  summary: 'A service mesh is an infrastructure layer for service-to-service traffic. A data plane of proxies (usually one next to every service instance) handles mutual TLS, load balancing, retries, timeouts, traffic splitting and telemetry, while a control plane distributes policy and certificates to them. It standardises reliability and security across languages, at the cost of extra resources, latency, operational complexity and a steep learning curve. Many teams do not need one.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: a phone network for your services',
      blocks: [
        { t: 'p', text: "Imagine 200 services written in four languages. The security team says every internal call must be encrypted and authenticated. The reliability team says every outbound call needs a timeout, a bounded number of retries with jitter and a circuit breaker. The platform team wants a latency and error-rate dashboard for every service pair, and the release team wants to send 5% of traffic to a new version. Without help, every one of those requirements becomes a library that you implement, version, patch and roll out across Java, Go, Python and Node codebases. Libraries drift: service A retries three times, service B retries forever, service C forgot timeouts, and the behaviour of the whole system is the accidental sum of 200 decisions." },
        { t: 'p', text: "A **service mesh** moves those behaviours out of the applications and into the network, as a dedicated layer. Each service instance gets a small **proxy** next to it. All traffic in and out of the service goes through that proxy, and the proxy applies the rules: encrypt, authenticate, balance, time out, retry, split, measure. The application just makes a plain call and is unaware. Because the proxies are the same everywhere, behaviour is uniform regardless of language, and because they are configured centrally, a policy change is a config push rather than 200 pull requests." },
        { t: 'callout', kind: 'analogy', title: 'A phone network', text: "Applications are people making calls. They do not implement encryption, routing or call recording; the network does. A mesh is that network for service calls: the proxies are the local exchanges and the control plane is the operator that configures them." },
        { t: 'p', text: "This builds directly on the sidecar and ambassador patterns from [[microservice-patterns]]. The mesh's contribution is the **control plane**: the thing that turns a thousand independent sidecars into one coordinated system." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: data plane, control plane, and a request through Envoy',
      blocks: [
        { t: 'h', text: 'Two planes' },
        { t: 'list', ordered: false, items: [
          "**Data plane:** the proxies that carry actual requests. In Istio (and many others) this is **Envoy**, a high-performance C++ proxy that originated at Lyft and is a graduated CNCF project. In Linkerd it is a purpose-built Rust 'micro-proxy'. The data plane does the work on every request: it must be fast and stable.",
          "**Control plane:** the management brain. It does not touch request traffic. It watches the platform (for Kubernetes: Services, Endpoints, Pods), accepts your policy as YAML, computes the configuration for every proxy, **pushes** it to them, and acts as a **certificate authority** that issues each workload an identity. In Istio the control plane is a single binary called `istiod`; Envoy proxies receive their configuration over the **xDS** APIs (listener, route, cluster and endpoint discovery services), a protocol that other meshes and gateways also use."
        ] },
        { t: 'diagram', dir: 'TB', caption: 'Control plane vs data plane. The control plane configures proxies and issues certificates; requests flow only through the data plane.', nodes: [
          { id: 'cp', label: 'Control plane', kind: 'service', sub: 'config, discovery, CA' },
          { id: 'pa', label: 'Proxy A', kind: 'gateway', sub: 'sidecar' },
          { id: 'sa', label: 'Service A', kind: 'service' },
          { id: 'pb', label: 'Proxy B', kind: 'gateway', sub: 'sidecar' },
          { id: 'sb', label: 'Service B', kind: 'service' },
          { id: 'tel', label: 'Metrics and traces', kind: 'external' }
        ], groups: [{ label: 'Pod A', nodes: ['pa', 'sa'] }, { label: 'Pod B', nodes: ['pb', 'sb'] }], edges: [
          { from: 'cp', to: 'pa', label: 'xDS config + certs', dashed: true },
          { from: 'cp', to: 'pb', label: 'xDS config + certs', dashed: true },
          { from: 'sa', to: 'pa', label: 'plain call' },
          { from: 'pa', to: 'pb', label: 'mTLS' },
          { from: 'pb', to: 'sb', label: 'plain call' },
          { from: 'pa', to: 'tel', label: 'telemetry', dashed: true },
          { from: 'pb', to: 'tel', label: 'telemetry', dashed: true }
        ] },
        { t: 'h', text: 'How traffic gets into the proxy' },
        { t: 'p', text: "In Kubernetes, the mesh uses a mutating admission webhook to **inject** a proxy container into each pod when it is created, plus either an init container or a CNI plugin that installs `iptables` rules in the pod's network namespace. Those rules redirect all outbound traffic to the proxy's outbound port (15001 in Istio) and all inbound traffic to its inbound port (15006). The application still calls `http://inventory:8080` as before; it never knows the call was intercepted. This transparency is the main selling point, and also the main source of debugging confusion." },
        { t: 'h', text: 'A request through the mesh' },
        { t: 'p', text: "Running example: the Orders service calls the Inventory service (`POST /reserve`). Inventory has three pods. A new version v2 is being canaried at 10%." },
        { t: 'sequence', caption: 'Orders to Inventory through two Envoy sidecars. The applications speak plain HTTP on localhost; the proxies speak mTLS to each other.', actors: [{ id: 'o', label: 'Orders app' }, { id: 'po', label: 'Orders proxy' }, { id: 'pi', label: 'Inventory proxy' }, { id: 'i', label: 'Inventory app' }], steps: [
          { from: 'o', to: 'po', text: 'POST inventory:8080/reserve', note: 'plain HTTP, redirected by iptables' },
          { from: 'po', to: 'po', text: 'match route, pick version', note: '90% v1, 10% v2 (traffic split)' },
          { from: 'po', to: 'po', text: 'pick endpoint', note: 'least-request across healthy pods; skip ejected outliers' },
          { from: 'po', to: 'pi', text: 'mTLS call, timeout 2s', note: 'client cert proves identity: orders service account' },
          { from: 'pi', to: 'pi', text: 'verify peer + authz policy', note: 'only orders may call POST /reserve' },
          { from: 'pi', to: 'i', text: 'POST /reserve (localhost)' },
          { from: 'i', to: 'pi', text: '200 OK', dashed: true },
          { from: 'pi', to: 'po', text: '200 OK + metrics recorded', dashed: true },
          { from: 'po', to: 'o', text: '200 OK', dashed: true }
        ] },
        { t: 'p', text: "Both proxies record the request's latency, status code and size and emit them as metrics and trace spans, so you get a golden-signal dashboard (rate, errors, duration) for every service pair **without** code changes. The trace itself still needs the application to propagate headers such as `traceparent` or `x-request-id`; proxies cannot guess which inbound request caused which outbound call ([[observability]])." },
        { t: 'h', text: 'What the mesh gives you' },
        { t: 'table', head: ['Capability', 'What the proxy does', 'Why it matters'], rows: [
          ['Mutual TLS (mTLS)', 'Each workload gets a short-lived certificate (in Istio, an X.509 certificate with a SPIFFE identity such as `spiffe://cluster.local/ns/shop/sa/orders`) from the mesh CA. Both sides present certificates and verify each other, and traffic is encrypted. Certificates rotate automatically, often daily or faster.', 'Zero-trust inside the cluster: no plaintext on the wire, and the callee knows who is calling, which enables authorisation by identity rather than by IP ([[https-tls]], [[authn-authz]])'],
          ['Authorisation policy', 'Allow or deny by caller identity, method, path or header, enforced in the callee proxy', 'Only Orders may call Inventory `/reserve`; Reporting may only `GET`'],
          ['Load balancing', 'Per-request (layer 7) balancing across endpoints with algorithms such as round robin, least request or ring hash; works for gRPC and HTTP/2 where connection-level balancing fails ([[load-balancing]], [[grpc-protobuf]])', 'Fixes the classic problem where one long-lived HTTP/2 connection pins all traffic to one pod'],
          ['Timeouts and retries', 'Per-route timeouts, retries on specified failure classes with a per-try timeout and a cap, optionally with backoff', 'Uniform behaviour; but see the retry-storm warning below ([[timeouts-load-shedding]], [[retries-backoff-jitter]])'],
          ['Circuit breaking and outlier detection', 'Limit concurrent connections and pending requests per upstream; eject endpoints that return consecutive 5xx errors for a cool-down', 'Stops sending traffic to a sick pod; sheds load to protect callers ([[circuit-breaker-bulkhead]])'],
          ['Traffic shifting', 'Weighted routing by version, header or cookie, mirroring (shadow) of traffic', 'Canary and blue-green releases, dark launches, per-tenant routing ([[deployment-strategies]])'],
          ['Fault injection', 'Inject delays or aborts into a percentage of requests', 'Chaos tests of timeouts and fallbacks without touching code ([[chaos-engineering]])'],
          ['Observability', 'Uniform metrics, access logs and trace spans for every hop', 'Golden signals and service topology for free']
        ] },
        { t: 'h', text: 'Traffic shifting in config' },
        { t: 'p', text: "The mesh's policy is declarative. This Istio `VirtualService` sends 90% of Inventory traffic to subset v1 and 10% to v2, with a timeout and a retry policy. A `DestinationRule` (not shown) defines the subsets by pod label and the outlier-detection settings." },
        { t: 'code', lang: 'yaml', caption: 'Istio VirtualService: canary 10% to v2, 2 s timeout, up to 2 retries on connection-level failures and 503.', code: "apiVersion: networking.istio.io/v1\nkind: VirtualService\nmetadata:\n  name: inventory\nspec:\n  hosts: [inventory]\n  http:\n  - route:\n    - destination: { host: inventory, subset: v1 }\n      weight: 90\n    - destination: { host: inventory, subset: v2 }\n      weight: 10\n    timeout: 2s\n    retries:\n      attempts: 2\n      perTryTimeout: 800ms\n      retryOn: connect-failure,refused-stream,503" },
        { t: 'p', text: "Rolling the canary forward is a matter of changing weights (10, 25, 50, 100) while watching the proxies' own error and latency metrics; rolling back is changing them back. Progressive delivery tools (Argo Rollouts, Flagger) automate that loop by reading mesh metrics." }
      ]
    },
    {
      id: 'variants',
      title: 'Variants: sidecar, ambient and proxyless meshes',
      blocks: [
        { t: 'p', text: "The classic design is a proxy per pod. It works and is well understood, but its costs scale with pod count, so newer designs shift the proxy elsewhere." },
        { t: 'compare', title: 'Mesh data-plane architectures', items: [
          { name: 'Sidecar proxy per pod', pros: ['Strong isolation and per-workload policy; mature in Istio and Linkerd.', 'Full L7 features available for every pod.'], cons: ['CPU and memory overhead multiplied by the number of pods.', 'Pod startup and shutdown ordering issues; sidecar upgrades require restarting workloads.', 'Two extra proxy hops per call (caller and callee side).'], useWhen: 'The default for Istio and Linkerd; right when you need full L7 control per workload.' },
          { name: 'Ambient / node-level (Istio ambient)', pros: ['A per-node `ztunnel` provides mTLS and L4 identity for all pods without sidecars; optional per-namespace L7 "waypoint" proxies only where needed.', 'No pod restarts to adopt or upgrade; much lower fixed overhead.'], cons: ['Newer, with a different failure and security model (a node component serves many workloads).', 'L7 features need waypoints, an extra hop for those paths.'], useWhen: 'Large fleets where most services only need mTLS and basic policy. Istio documents ambient mode, which it moved to generally available during 2024.' },
          { name: 'Proxyless (library-based gRPC xDS)', pros: ['The gRPC library itself talks xDS to the control plane; no proxy hop at all.', 'Lowest latency and overhead.'], cons: ['Only works for languages and libraries that support it; behaviour is back in the application process.', 'Fewer features than a full proxy.'], useWhen: 'Latency-sensitive gRPC-heavy fleets already standardised on a supported library.' },
          { name: 'Kernel / eBPF based (Cilium)', pros: ['Handles much of L3/L4 policy and observability in the kernel without a per-pod proxy.', 'Fits teams already using Cilium as the CNI.'], cons: ['L7 features still use a proxy (Envoy) in some modes; a different set of trade-offs and kernel requirements.'], useWhen: 'You already run Cilium and want network policy plus mTLS-like features with lower overhead.' }
        ] },
        { t: 'h', text: 'Who is who' },
        { t: 'list', ordered: false, items: [
          "**Istio:** the most feature-rich and the most complex; Envoy data plane, `istiod` control plane; originated at Google, IBM and Lyft.",
          "**Linkerd:** the original 'service mesh' name came from Buoyant; it focuses on simplicity, a lightweight Rust proxy and low operational burden; a CNCF graduated project. Check its current release and licensing policy before adopting, since the project's distribution model has changed over time.",
          "**Envoy:** not a mesh by itself but the proxy under many: Istio, Consul Connect, AWS App Mesh and Envoy Gateway use it. Used standalone as an edge proxy and gateway by many companies.",
          "**Consul (HashiCorp):** service discovery and a mesh with its own proxy or Envoy.",
          "**Cilium service mesh:** the eBPF-based approach above.",
          "**AWS App Mesh:** an Envoy-based managed mesh. AWS announced its retirement, with end of support on September 30, 2026, so do not pick it for new designs; AWS now points users to other options such as ECS Service Connect and VPC Lattice. (Product names and lifecycles in the cloud change quickly, so verify.)"
        ] },
        { t: 'h', text: 'Mesh vs API gateway' },
        { t: 'p', text: "People confuse the two. The API gateway ([[api-gateway]]) sits at the **edge** and handles **north-south** traffic: external clients into your system, with concerns such as public authentication, API keys, rate limiting by customer and request transformation. The mesh handles **east-west** traffic: service to service inside. They are complementary, and in practice gateways are often Envoy-based and can be part of the mesh." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs: cost, complexity, and when not to use a mesh',
      blocks: [
        { t: 'table', head: ['Benefit', 'Corresponding cost'], rows: [
          ['Uniform security and reliability behaviour in every language', 'You now operate a distributed system (the control plane and N proxies) on the critical path of every call. A bad control-plane push can break traffic everywhere.'],
          ['No application changes for mTLS, retries, metrics', 'Transparent interception makes failure modes opaque: `iptables` redirects, init-container ordering, protocol sniffing, and sidecar-not-ready races are hard to debug.'],
          ['Centralised policy and rollouts', 'Config sprawl: dozens of CRDs (routes, destination rules, policies). A one-character mistake in a routing rule can black-hole a service.'],
          ['Free telemetry', 'Telemetry volume and cost; high-cardinality metrics can overwhelm monitoring.'],
          ['Language-independent', 'Resource tax: each sidecar consumes CPU and memory (tens of megabytes of RAM each is typical, more under load and with large configs) multiplied by pod count.'],
          ['Fine-grained traffic control', 'Added latency: each hop adds two proxy traversals. Usually on the order of a millisecond or less at p50 per call, with a larger effect on tail latency; measure for your workload.']
        ] },
        { t: 'h', text: 'Mesh-specific failure modes' },
        { t: 'list', ordered: false, items: [
          "**Retry amplification.** If the application retries 3 times and the mesh retries 3 times, one failure becomes 9 attempts. Put retries in one layer, set per-try timeouts, and use retry budgets (Linkerd has first-class retry budgets; Envoy supports retry budgets and circuit-breaker limits on concurrent retries).",
          "**Timeout mismatch.** The mesh timeout must be shorter than the caller's own deadline; otherwise the caller gives up while the mesh keeps retrying on its behalf and wasting capacity.",
          "**Retrying non-idempotent calls.** A retry on `POST /charge` that the proxy replays after a lost response may double-charge. Only retry what is idempotent, or use idempotency keys ([[idempotency-exactly-once]]).",
          "**Control-plane outage.** Proxies keep running with the last configuration they received, so existing traffic continues, but new pods may not get config or certificates and certificate expiry becomes a clock. Design for the control plane being down for a while.",
          "**Certificate and CA problems.** Expired root or intermediate certificates are a classic outage cause for meshes. Monitor expiry and rehearse rotation.",
          "**Protocol surprises.** The proxy must know whether a port is HTTP, gRPC or raw TCP; misdetected protocols (server-first protocols such as some databases) can hang connections.",
          "**Upgrade pain.** Upgrading the mesh means restarting every workload for sidecar designs, with version-skew windows between control and data planes."
        ] },
        { t: 'h', text: 'When NOT to use a mesh' },
        { t: 'list', ordered: false, items: [
          "A handful of services, or fewer than a few teams: a shared client library plus a gateway is simpler.",
          "A single-language fleet where a mature library already does retries, timeouts and tracing well. The mesh's biggest argument, language independence, disappears.",
          "No platform or SRE capacity to own the mesh. An unowned mesh becomes a mystery layer that only fails at night.",
          "Latency-critical paths where you cannot spare any extra hop, unless using proxyless or ambient.",
          "Not on Kubernetes (or a similar orchestrator): meshes assume a platform that injects and discovers.",
          "You only need mTLS: consider your cloud provider's equivalent, or an ambient / node-level approach, before taking on a full L7 mesh."
        ] },
        { t: 'callout', kind: 'sde2', title: 'Decision rule', text: "Adopt a mesh when the problem is **many services in many languages with uniform security or traffic-control requirements** and you have people to run it. Start by turning on one feature (mTLS or canary routing) in a few namespaces; do not adopt 'the mesh' as a whole. If the pain is retries and timeouts in a single language, fix it with a library first." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world use',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Lyft** built Envoy to solve exactly the language-fragmentation problem described above, then open-sourced it in 2016; its fleet used Envoy at both edge and service-to-service layers.",
          "**Google, IBM and Lyft** launched Istio in 2017, combining Envoy with a control plane; it became the reference mesh. Google Cloud's Cloud Service Mesh and several vendors offer managed Istio-based products (names have changed over the years).",
          "**Linkerd** was among the first meshes (originally on the JVM, then rewritten in Rust as Linkerd2); widely used for its small footprint and ease of adoption.",
          "**Large enterprises** commonly adopt a mesh primarily for **mTLS and identity-based authorisation** to satisfy compliance (encryption in transit everywhere, service-level least privilege), and secondarily for canary rollouts.",
          "**Netflix** built an earlier equivalent as in-process libraries (the Ribbon, Hystrix and Eureka stack) before meshes existed, and has publicly discussed adopting Envoy-based proxies in its platform since. Other large companies likewise ran bespoke RPC and routing layers first; treat the details as company-specific.",
          "**Cloud-native managed alternatives:** AWS VPC Lattice and ECS Service Connect, Google Cloud Service Mesh, Azure's service mesh add-ons for AKS (Istio-based, with names that have changed). Verify the current offering names before citing them."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "The mesh is a low-frequency topic, but when the interviewer says 'how do your services securely talk to each other' or 'how do you roll out a new version safely', it is the senior-level answer. Do not volunteer a mesh in a 45-minute design for a URL shortener. Mention it for a large polyglot microservice platform, or when asked about mTLS, zero trust or canary routing, and be ready to say why you might not use it." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "A service mesh adds a proxy next to every service instance, the data plane, which handles mTLS, load balancing, timeouts, retries, circuit breaking, traffic splitting and metrics. A control plane such as istiod pushes configuration and issues short-lived identity certificates. Apps stay unchanged and behaviour is uniform across languages, so I can enforce 'only Orders may call Inventory' and canary at 10% with a config change. The costs are per-pod resource overhead, extra hops, operational complexity and opaque failure modes, so with few services or one language I would use a library and an API gateway instead." },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "**'What happens if the control plane goes down?'** The data plane keeps serving with its last known config; you lose config changes, new pod onboarding and eventually certificate rotation. Run it highly available and alert on certificate expiry.",
          "**'How is mTLS set up without app changes?'** Sidecars terminate and originate TLS using workload certificates from the mesh CA; the app speaks plaintext on localhost.",
          "**'Mesh versus gateway?'** Gateway is north-south and client-facing policy; mesh is east-west service-to-service.",
          "**'Won't retries in the mesh and the app multiply?'** Yes; choose one layer, add retry budgets, per-try timeouts, and only retry idempotent calls.",
          "**'What is the latency cost?'** Two extra proxy hops per call, typically small at the median and visible at the tail; measure, or use ambient or proxyless modes.",
          "**'How do you do a canary?'** Weighted routing between two subsets, watch error rate and latency from proxy metrics, increase weight, auto-rollback on SLO breach ([[deployment-strategies]], [[slo-sla-sli]])."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Separating the planes clearly, explaining how traffic is intercepted, naming the real cost (resources, hops, ops, retry amplification), and being willing to say 'we do not need it yet'. Weak answers present a mesh as a free security and reliability upgrade." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Adopting a mesh for 8 services.** The operational load exceeds the benefit. Start with libraries and a gateway.",
          "**Big-bang rollout.** Enabling strict mTLS everywhere at once breaks every non-mesh client. Roll out in permissive mode, migrate namespace by namespace, then enforce.",
          "**Stacked retries and timeouts.** App, sidecar and gateway each with their own settings. Document one retry owner and propagate deadlines.",
          "**Treating the mesh as a substitute for application-level resilience.** Fallbacks, idempotency and graceful degradation still belong in the app.",
          "**Ignoring cost.** Sidecar CPU and memory are real money across thousands of pods; set resource requests and limits and track them.",
          "**Forgetting header propagation.** Distributed tracing breaks silently when the app does not forward trace headers.",
          "**Letting the control plane become a single point of failure.** Run replicas, protect config with validation and staged rollout, and test what happens when it is unavailable.",
          "**Assuming plain Kubernetes Services do the same thing.** kube-proxy balances connections (layer 4), not requests; it will not spread a long-lived gRPC connection across pods or retry intelligently."
        ] }
      ]
    }
  ],
  takeaways: [
    "A service mesh moves cross-cutting traffic concerns (mTLS, retries, timeouts, circuit breaking, traffic shifting, telemetry) out of application code into proxies, uniformly across languages.",
    "Data plane = proxies on the request path (Envoy, Linkerd's Rust proxy); control plane = configures proxies over xDS-style APIs and acts as the certificate authority. Requests never go through the control plane.",
    "mTLS gives encryption plus workload identity (SPIFFE-style), which enables authorisation by caller identity instead of IP.",
    "Traffic shifting by weights enables canary and blue-green releases driven by the proxies' own metrics, with rollback as a config change.",
    "The mesh costs per-pod resources, extra hops, operational complexity and opaque failure modes (interception, retry amplification, certificate expiry, control-plane pushes).",
    "Ambient, proxyless and eBPF approaches reduce overhead by moving or removing the per-pod proxy.",
    "Gateway handles north-south edge traffic; mesh handles east-west traffic. They complement each other.",
    "Skip the mesh with few services, a single language, or no platform team; start with one feature in a few namespaces."
  ],
  interviewQuestions: [
    { q: 'Explain how a service mesh works and what problem it solves.', level: 'SDE-3', hint: 'Two planes, transparent interception, uniform policy.', answer: [
      'Problem: in a polyglot fleet, every service reimplements TLS, retries, timeouts and metrics inconsistently.',
      'Data plane: a proxy per instance (Envoy) intercepts all inbound and outbound traffic via iptables redirection and applies routing, mTLS, load balancing, retries, circuit breaking and telemetry.',
      'Control plane: watches the orchestrator, takes policy as config, pushes it to proxies (xDS) and issues short-lived workload certificates.',
      'Result: uniform behaviour with no app changes; cost is overhead, hops and operational complexity.'
    ] },
    { q: 'Your team wants strict zero-trust between 150 services. How do you get mTLS and service-level authorisation, and what are the rollout risks?', level: 'SDE-3', hint: 'Identity, permissive mode, migration.', answer: [
      'Use mesh-issued short-lived workload certificates with SPIFFE-style identities; proxies handle the handshake, so apps are unchanged.',
      'Authorisation policy by caller identity, method and path (Orders can call Inventory reserve; nobody else).',
      'Roll out in permissive mode, migrate namespaces gradually while monitoring plaintext traffic, then switch to strict; handle non-mesh clients through gateways or exemptions.',
      'Risks: certificate or CA expiry, control-plane outage affecting new pods, protocol detection issues, sidecar startup races. Monitor expiry and rehearse rotation.'
    ] },
    { q: 'Both your application client and the mesh are configured to retry failed calls 3 times. What goes wrong and how do you fix it?', level: 'SDE-2', hint: 'Multiplication, idempotency, deadlines.', answer: [
      'One logical failure produces up to 9 attempts (more with a gateway layer), which can turn a partial outage into a retry storm.',
      'Pick a single layer for retries (usually the mesh or the client, not both), add per-try timeouts, a retry budget and backoff with jitter.',
      'Ensure the total mesh timeout is below the caller deadline, and retry only idempotent operations or use idempotency keys.'
    ] },
    { q: 'When would you recommend against adopting a service mesh?', level: 'SDE-2', hint: 'Scale, language, people.', answer: [
      'Few services or few teams: libraries and a gateway cover the needs at much lower complexity.',
      'A single-language fleet with a mature resilience library removes the language-independence benefit.',
      'No platform capacity: the mesh needs owners, upgrades and on-call.',
      'Hard latency budgets or constrained resources; consider ambient or proxyless modes or adopt only mTLS via a lighter mechanism.'
    ] }
  ],
  quiz: [
    { q: 'A mesh control plane crashes for 30 minutes. What is the immediate effect on in-flight service-to-service traffic?', options: ['All requests fail because proxies cannot route without the control plane', 'Existing traffic continues using the last configuration the proxies received; new config and new pods are affected', 'Requests fall back to plaintext on the application ports', 'Proxies restart and drop all connections'], answer: 1, explain: 'The control plane is off the request path. Proxies keep serving with cached config and certificates. The risks are new pods not onboarding and certificates expiring if the outage is long, so design for control-plane unavailability.' },
    { q: 'A gRPC client opens one long-lived HTTP/2 connection to a Kubernetes Service with 5 pods, and one pod receives nearly all traffic. Why, and what fixes it?', options: ['Kubernetes randomly chooses pods per request; add more replicas', 'DNS caching; shorten the TTL', 'kube-proxy balances per connection (L4), so all multiplexed requests share one pod; an L7 proxy such as a mesh sidecar balances per request', 'The pods have different CPU limits'], answer: 2, explain: 'HTTP/2 multiplexes many requests on one connection, and connection-level balancing pins them all to one backend. A layer-7 proxy (mesh sidecar, or client-side gRPC balancing) distributes individual requests.' },
    { q: 'Orders calls `POST /charge` through the mesh, and the mesh is configured to retry on timeouts. The payment service sometimes processes the call but the response is lost. What is the risk?', options: ['The proxy encrypts the request twice', 'The retry may re-execute the charge, causing a double charge unless the endpoint is idempotent (idempotency key)', 'The circuit breaker opens permanently', 'mTLS certificates expire'], answer: 1, explain: 'A lost response looks like a timeout, and the proxy cannot tell whether the operation ran. Retrying non-idempotent operations is unsafe; use idempotency keys or restrict retries to safe methods.' },
    { q: 'You have 12 services, all in Go, with a good internal client library that handles retries, timeouts and tracing, and no platform team. What do you do?', options: ['Adopt Istio with sidecars for all 12 services', 'Adopt a full mesh plus a second mesh for the edge', 'Keep the library and an API gateway; revisit if languages multiply or compliance demands uniform mTLS', 'Rewrite the services as serverless functions'], answer: 2, explain: 'The main arguments for a mesh (language independence, uniform policy at scale, a team to run it) do not hold here. The library already provides the features at lower complexity. Revisit when the conditions change.' },
    { q: 'In Istio-style sidecar meshes, how does application traffic end up at the proxy without code changes?', options: ['The application is recompiled with the proxy library', 'DNS names are replaced with the proxy IP globally', 'The load balancer forwards all traffic to the control plane', 'iptables rules in the pod network namespace, set by an init container or CNI plugin, redirect inbound and outbound traffic to the sidecar'], answer: 3, explain: 'Injection adds a proxy container, and network rules in the pod redirect all TCP traffic to it. The app sees nothing, which is the transparency that makes meshes attractive and sometimes hard to debug.' },
    { q: 'What is the primary difference between an API gateway and a service mesh?', options: ['A gateway governs north-south traffic from external clients at the edge; a mesh governs east-west service-to-service traffic inside', 'A gateway uses TLS; a mesh does not', 'A mesh is only for databases', 'There is no difference; they are interchangeable names'], answer: 0, explain: 'Gateways handle client-facing concerns such as API keys, public auth and per-customer rate limits. Meshes handle internal concerns such as mTLS between services, retries and traffic splitting. They are often used together and may share the Envoy proxy.' }
  ],
  flashcards: [
    { front: 'Service mesh', back: 'An infrastructure layer where proxies (data plane) handle service-to-service mTLS, load balancing, retries, timeouts, traffic splitting and telemetry, configured by a control plane.' },
    { front: 'Data plane vs control plane', back: 'Data plane: the proxies carrying requests. Control plane: pushes config and certificates to proxies and watches the platform; it is not on the request path.' },
    { front: 'Envoy', back: 'High-performance C++ proxy from Lyft (CNCF graduated), configured dynamically via xDS APIs; the data plane in Istio and many gateways.' },
    { front: 'xDS', back: 'The family of discovery APIs (listeners, routes, clusters, endpoints, secrets) that a control plane uses to configure Envoy-style proxies dynamically.' },
    { front: 'mTLS in a mesh', back: 'Both sides present short-lived workload certificates (with identities like SPIFFE IDs) issued by the mesh CA; gives encryption plus caller identity for authorisation.' },
    { front: 'How is traffic captured in a sidecar mesh?', back: 'A mutating webhook injects the proxy, and iptables rules in the pod network namespace redirect inbound and outbound TCP to it, so apps are unchanged.' },
    { front: 'North-south vs east-west traffic', back: 'North-south: external clients into the system (API gateway). East-west: service to service inside (mesh).' },
    { front: 'Retry amplification in a mesh', back: 'App retries times mesh retries multiply attempts (3 x 3 = 9). Retry in one layer, use per-try timeouts and budgets, and retry only idempotent calls.' },
    { front: 'Ambient mesh', back: 'Istio mode that replaces per-pod sidecars with a per-node L4 proxy (ztunnel) for mTLS and optional L7 waypoint proxies, lowering overhead.' },
    { front: 'When not to use a mesh', back: 'Few services, one language with a good library, no platform team, or hard latency or resource limits. Adopt one feature in few namespaces first.' }
  ],
  resources: [
    { title: 'What is Istio?', url: 'https://istio.io/latest/docs/concepts/what-is-istio/', type: 'docs', author: 'Istio project', why: 'Official overview of traffic management, security and observability features.', free: true },
    { title: 'Istio architecture', url: 'https://istio.io/latest/docs/ops/deployment/architecture/', type: 'docs', author: 'Istio project', why: 'Precise description of the control plane, data plane and how they interact.', free: true },
    { title: 'What is Envoy?', url: 'https://www.envoyproxy.io/docs/envoy/latest/intro/what_is_envoy', type: 'docs', author: 'Envoy project', why: 'Design goals of the proxy underlying most meshes, including the out-of-process architecture.', free: true },
    { title: 'Linkerd overview', url: 'https://linkerd.io/2/overview/', type: 'docs', author: 'Linkerd project', why: 'A simpler, lightweight take on the mesh with a clear architecture explanation.', free: true },
    { title: 'Sidecar pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/sidecar', type: 'docs', author: 'Microsoft', why: 'The pattern underneath the mesh, with lifecycle considerations.', free: true }
  ]
});
