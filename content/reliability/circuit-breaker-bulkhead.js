SDH.addTopic({
  id: 'circuit-breaker-bulkhead',
  track: 'reliability',
  kind: 'concept',
  title: 'Circuit Breakers & Bulkheads',
  subtitle: 'Stop calling a dependency that is failing, and wall off resources so one bad dependency cannot sink everything else.',
  level: 2,
  minutes: 32,
  importance: 3,
  tags: ['circuit-breaker', 'bulkhead', 'fallback', 'hystrix', 'resilience4j', 'fail-fast', 'isolation', 'resilience'],
  prereqs: ['failure-modes-spof', 'retries-backoff-jitter'],
  related: ['timeouts-load-shedding', 'service-mesh', 'microservice-patterns', 'api-gateway', 'observability', 'chaos-engineering', 'dead-letter-backpressure', 'slo-sla-sli'],
  summary: "A circuit breaker watches calls to a dependency and, when failures or slow calls cross a threshold, opens so that further calls fail immediately instead of waiting. After a cool-down it lets a few trial calls through (half-open) to test recovery. A bulkhead partitions threads, connections or queues per dependency so a slow one can only consume its own share. Together with timeouts, retries and fallbacks they stop failures from cascading.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the fuse box and the ship hull',
      blocks: [
        { t: 'p', text: "In a house, when a faulty appliance draws too much current, the fuse or breaker trips and cuts that circuit. The appliance stays broken but the rest of the house keeps its lights. Without the breaker the wiring overheats and the whole building is at risk. In software, a **circuit breaker** does the same for calls to a failing dependency: after enough failures it trips, and the caller stops trying for a while." },
        { t: 'p', text: "Why would we not just keep calling? Because calling a broken dependency is expensive for the **caller**. Each call waits for a timeout, holding a thread, a connection and memory. Consider a service with 200 request threads handling 1,000 requests per second. It calls a recommendations service that normally answers in 50 ms. By Little's law the number of calls in flight is rate x latency = 1,000 x 0.05 = 50 threads. Recommendations starts hanging and every call waits the full 5 second timeout: now 1,000 x 5 = 5,000 calls want a thread, and the 200 threads are all blocked within about a fifth of a second. The checkout endpoint, which never touches recommendations, also needs a thread, and finds none. One optional dependency has taken down the whole service." },
        { t: 'callout', kind: 'analogy', title: 'Ship bulkheads', text: "A ship hull is divided into watertight compartments. A breach floods one compartment and the rest stay afloat. A bulkhead in software divides your resources (threads, connections, queue slots) into compartments per dependency or per kind of work, so when one floods, the others keep working. The circuit breaker is the crew closing the door to the flooded compartment so no more water enters." },
        { t: 'h', text: 'Two ideas, two jobs' },
        { t: 'table', head: ['Pattern', 'Problem it solves', 'Mechanism', 'Analogy'], rows: [
          ['Circuit breaker', 'Repeatedly calling something that is down wastes resources and delays recovery', 'Track outcomes; when unhealthy, fail fast without calling; probe periodically', 'Fuse'],
          ['Bulkhead', 'A slow dependency consumes all shared resources', 'Cap concurrency per dependency with separate pools or semaphores', 'Watertight compartment'],
          ['Timeout', 'One call can hang forever', 'Bound the wait for each call ([[timeouts-load-shedding]])', 'Egg timer'],
          ['Retry', 'Transient errors', 'Try again with backoff ([[retries-backoff-jitter]])', 'Knock again'],
          ['Fallback', 'The user still needs a response', 'Return a cached, default or degraded result', 'Plan B']
        ], caption: 'These are layers of one defence. Each covers a gap that the others leave. The popular libraries (Hystrix, Resilience4j, Polly) package all of them.' }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How a circuit breaker works',
      blocks: [
        { t: 'h', text: 'Three states' },
        { t: 'list', ordered: false, items: [
          "**Closed** (normal). Calls pass through. The breaker records each outcome in a sliding window. If the failure rate (or slow-call rate) crosses the threshold, it trips to open.",
          "**Open** (tripped). Calls are rejected immediately with an error (a `CallNotPermitted` exception, or the fallback result) without touching the dependency. This protects the dependency from extra load and the caller from waiting. After a configured wait duration it moves to half-open.",
          "**Half-open** (probing). A small number of trial calls are allowed through. If they succeed (enough of them), the breaker closes again. If they fail, it goes back to open and the wait starts over."
        ] },
        { t: 'diagram', dir: 'LR', caption: 'The circuit breaker state machine. Closed counts outcomes, open rejects instantly, half-open probes with a few trial calls.', nodes: [
          { id: 'closed', label: 'CLOSED', kind: 'service', sub: 'calls flow, outcomes counted' },
          { id: 'open', label: 'OPEN', kind: 'external', sub: 'calls fail fast' },
          { id: 'half', label: 'HALF-OPEN', kind: 'worker', sub: 'few trial calls' }
        ], edges: [
          { from: 'closed', to: 'open', label: 'failure rate over threshold' },
          { from: 'open', to: 'half', label: 'wait duration elapsed' },
          { from: 'half', to: 'closed', label: 'trial calls succeed' },
          { from: 'half', to: 'open', label: 'a trial call fails', dashed: true }
        ] },
        { t: 'viz', id: 'circuit-breaker', caption: 'Make the dependency fail and watch the breaker trip, then recover through half-open. Try changing the threshold and the wait time.' },
        { t: 'h', text: 'Worked example with numbers' },
        { t: 'p', text: "Configuration: sliding window of the last 20 calls, minimum 10 calls before evaluating, failure threshold 50 percent, open wait 30 seconds, 3 trial calls in half-open." },
        { t: 'calc', title: 'A breaker trips and recovers', lines: [
          { label: 'Closed: 14 of the last 20 calls succeed, 6 fail', expr: '6 / 20', result: '30% failures, stays closed' },
          { label: 'The dependency degrades: 11 of the last 20 fail', expr: '11 / 20', result: '55% failures > 50%, trips OPEN' },
          { label: 'Open for 30 s at 1,000 rps: calls rejected without waiting', expr: '30 x 1,000', result: '30,000 calls fail in microseconds instead of holding threads for 5 s' },
          { label: 'Threads saved vs waiting out the timeout', expr: '1,000 rps x 5 s', result: '5,000 calls not blocked' },
          { label: 'After 30 s: half-open, 3 trial calls', expr: '3 calls; 3 succeed', result: 'CLOSED again' },
          { label: 'If 1 of the 3 trials fails (policy: any failure re-opens)', expr: 'back to OPEN', result: 'another 30 s wait' }
        ], note: "The minimum call count matters. Without it, one failed call out of one is a 100 percent failure rate and trips the breaker during startup or at low traffic. Library defaults vary (Resilience4j, for example, defaults to a 50 percent threshold and a window of 100 calls with a minimum of 100; Hystrix evaluated a 10 second rolling window with a minimum of 20 requests and a 50 percent error threshold). Check the current documentation and tune to your traffic." },
        { t: 'sequence', caption: 'What the caller experiences: failures accumulate, the breaker opens, then probes and recovers.', actors: [{ id: 'app', label: 'Caller' }, { id: 'cb', label: 'Circuit breaker' }, { id: 'dep', label: 'Dependency' }], steps: [
          { from: 'app', to: 'cb', text: 'call()' },
          { from: 'cb', to: 'dep', text: 'forward (state CLOSED)' },
          { from: 'dep', to: 'cb', text: 'timeout / 503', dashed: true, note: 'failure count rises past 50%' },
          { from: 'cb', to: 'app', text: 'error, breaker now OPEN', dashed: true },
          { from: 'app', to: 'cb', text: 'call()', note: '30 s window' },
          { from: 'cb', to: 'app', text: 'rejected at once, or fallback result', dashed: true, note: 'dependency not contacted' },
          { from: 'app', to: 'cb', text: 'call()', note: 'after wait: HALF-OPEN' },
          { from: 'cb', to: 'dep', text: 'trial call' },
          { from: 'dep', to: 'cb', text: '200 OK', dashed: true, note: 'enough successes: CLOSED' },
          { from: 'cb', to: 'app', text: 'result', dashed: true }
        ] },
        { t: 'h', text: 'What counts as a failure' },
        { t: 'list', ordered: false, items: [
          "Exceptions, connection errors and timeouts: always.",
          "HTTP 5xx: yes. HTTP 4xx: usually **no**, because a 404 or a validation error means the dependency is working and the request was bad. A breaker that opens on 400s turns one buggy client into an outage for everyone.",
          "**Slow calls**: a dependency that answers correctly in 8 seconds is as harmful as one that errors. Good breakers also track a slow-call rate, for example opening when more than 50 percent of calls exceed 2 seconds.",
          "Application-level \"bad but 200\" responses: only if you explicitly classify them."
        ] },
        { t: 'h', text: 'Granularity: what does one breaker cover' },
        { t: 'p', text: "One breaker per **dependency** is the baseline. Going finer (per endpoint, per host, per tenant) avoids one failing endpoint taking down calls to healthy ones; going coarser protects better but gives collateral damage. In a client talking to a fleet of 20 instances of a service, one breaker for the whole fleet opens when the fleet is broadly unhealthy, while per-host ejection (outlier detection) removes just a bad instance. Service meshes provide the latter ([[service-mesh]]); applications usually need the former." }
      ]
    },
    {
      id: 'bulkhead',
      title: 'Bulkheads: capping the blast radius inside one process',
      blocks: [
        { t: 'p', text: "A circuit breaker reacts after failures have been observed. A **bulkhead** is a standing limit that works even before the first failure is counted: it ensures that no single dependency or workload class can use more than its share of a scarce resource." },
        { t: 'h', text: 'Two implementations' },
        { t: 'compare', title: 'Thread-pool bulkhead vs semaphore bulkhead', items: [
          { name: 'Thread-pool isolation', pros: ['The call runs on a dedicated pool, so the caller can give up on timeout even if the underlying call is hung, and at most pool-size calls can be stuck.', 'Natural timeouts and queueing at the pool; rejected tasks fail immediately.', 'Strongest isolation, which is how Hystrix did it by default.'], cons: ['Extra thread hops add overhead and context switching.', 'More threads and more tuning (pool sizes, queue depth).', 'Thread-local context (trace ids, security) must be propagated manually.'], useWhen: 'Calling blocking, unreliable remote services where hangs are plausible.' },
          { name: 'Semaphore isolation', pros: ['Very cheap: just a counter limiting concurrent calls.', 'Runs on the caller thread, so context propagation is simple.', 'Fits non-blocking or async clients.'], cons: ['The caller thread is still occupied for as long as the call takes (if the client has no timeout, the thread stays stuck).', 'Weaker protection when calls can truly hang.'], useWhen: 'Fast or well-timed-out calls, reactive stacks, or when overhead matters. This is the Resilience4j default style.' }
        ] },
        { t: 'calc', title: 'Bulkhead sizing with Little\'s law', lines: [
          { label: 'Recommendations calls at peak', expr: '400 requests/s', result: '400 rps' },
          { label: 'Normal latency 50 ms: concurrent calls needed', expr: '400 x 0.05', result: '20 in flight' },
          { label: 'Headroom for p99 spikes and bursts (about 1.5x)', expr: '20 x 1.5', result: 'pool of 30' },
          { label: 'Dependency hangs; with a 30-call bulkhead, concurrent calls stuck', expr: 'capped at 30', result: '30 threads (15 percent of 200)' },
          { label: 'Excess calls (almost all of the 400 per second)', expr: 'no free slot', result: 'fail fast to the fallback, no waiting' },
          { label: 'Threads left for checkout', expr: '200 - 30', result: '170, service keeps working' }
        ], note: "Without the bulkhead, the hang consumes all 200 threads within a fraction of a second. With it, a failing optional feature costs 15 percent of capacity and the rest of the service is unaffected. Size from measured concurrency (rate x latency) plus headroom, not from guesses, and watch the rejection metric." },
        { t: 'diagram', dir: 'LR', caption: 'Bulkheads: each dependency gets its own pool. The recommendations pool is saturated and rejecting, while payments and inventory are unaffected.', nodes: [
          { id: 'api', label: 'Request threads', kind: 'service', sub: '200 total' },
          { id: 'p1', label: 'Payments pool: 60', kind: 'worker', sub: 'healthy' },
          { id: 'p2', label: 'Inventory pool: 40', kind: 'worker', sub: 'healthy' },
          { id: 'p3', label: 'Recs pool: 30', kind: 'worker', sub: 'full, rejecting' },
          { id: 'pay', label: 'Payment service', kind: 'external' },
          { id: 'inv', label: 'Inventory service', kind: 'external' },
          { id: 'rec', label: 'Recs service (slow)', kind: 'external' }
        ], edges: [
          { from: 'api', to: 'p1' },
          { from: 'api', to: 'p2' },
          { from: 'api', to: 'p3' },
          { from: 'p1', to: 'pay' },
          { from: 'p2', to: 'inv' },
          { from: 'p3', to: 'rec', dashed: true }
        ] },
        { t: 'h', text: 'Bulkheads beyond thread pools' },
        { t: 'list', ordered: false, items: [
          "**Connection pools per dependency**: a separate database connection pool for the reporting queries, so a runaway report cannot starve checkout.",
          "**Per-tenant or per-priority queues and quotas**: one noisy tenant cannot use all workers ([[multi-tenancy]], [[rate-limiting-algorithms]]).",
          "**Separate deployments**: put batch and interactive traffic on different instances, or critical and non-critical APIs on different fleets.",
          "**Kubernetes and OS limits**: CPU and memory limits per container, cgroups, separate node pools. These are bulkheads against noisy neighbours.",
          "**Cells and shuffle sharding** for whole-stack isolation ([[failure-modes-spof]])."
        ] }
      ]
    },
    {
      id: 'fallbacks',
      title: 'What to do when the breaker is open: fallbacks',
      blocks: [
        { t: 'p', text: "Fast failure is better than slow failure, but a good design also decides what the user gets. A **fallback** is the response produced when the real call is rejected, times out or fails." },
        { t: 'table', head: ['Fallback type', 'Example', 'Cost / risk'], rows: [
          ['Cached or stale data', 'Show last known product recommendations or price from cache ([[caching-fundamentals]])', 'Data may be stale; label it or bound its age'],
          ['Default or static value', 'Empty recommendation list, generic banner, "recommended for you" replaced by bestsellers', 'Lower quality but safe'],
          ['Feature degradation', 'Hide the reviews section, disable personalisation, skip the fraud score and apply a conservative rule', 'Needs product agreement on what may be dropped'],
          ['Queue for later', 'Accept the order, send the email or analytics event later via a queue ([[message-queues]])', 'Needs idempotent consumers and user expectations to match'],
          ['Alternate provider', 'Fail over from payment gateway A to B', 'Needs a second integration that is tested and costs money'],
          ['Fail with a clear error', 'Return 503 with Retry-After and a helpful message', 'Honest, and right for writes that cannot be faked']
        ] },
        { t: 'callout', kind: 'warn', title: 'Fallbacks are code that rarely runs', text: "A fallback path is exercised only during failures, so it is the least tested code in the system. Worse, a fallback that calls another remote service creates a second dependency that fails at the same moment under load. Amazon's Builders Library article \"Avoiding fallback in distributed systems\" argues for preferring designs that simply stay statically stable over elaborate fallbacks. Keep fallbacks local (cache, constants), simple, and test them with fault injection ([[chaos-engineering]])." },
        { t: 'h', text: 'Not everything can degrade' },
        { t: 'p', text: "Fallbacks fit **reads** and **optional features**. For a payment capture, returning a default would be fraud or data loss. For such writes the right response is a fast, explicit failure the caller can handle (retry later, queue a saga step, show an error), plus protecting the dependency with the breaker ([[saga-pattern]])." }
      ]
    },
    {
      id: 'combining',
      title: 'Combining timeout, retry, breaker and bulkhead',
      blocks: [
        { t: 'p', text: "The patterns stack, and order matters. A commonly recommended nesting, from outside in, is: **fallback -> retry -> circuit breaker -> bulkhead -> timeout -> the call**. Resilience4j documents a similar default aspect order: Retry wraps CircuitBreaker, which wraps RateLimiter, TimeLimiter and Bulkhead around the function." },
        { t: 'steps', title: 'What each layer does to one call', items: [
          { title: 'Fallback (outermost)', text: "If everything below fails, produce a degraded answer or a clean error." },
          { title: 'Retry', text: "On a retryable error, wait with backoff and jitter and try again, within the overall deadline ([[retries-backoff-jitter]])." },
          { title: 'Circuit breaker', text: "If open, reject without touching the dependency. Each attempt, including retries, is recorded. The retry loop stops quickly because the breaker rejects." },
          { title: 'Bulkhead', text: "Acquire a slot in the dependency's pool. If none is free, reject immediately instead of queueing indefinitely." },
          { title: 'Timeout', text: "Bound the actual remote call. Timeouts are what convert 'slow' into 'failed' so the breaker and bulkhead see it ([[timeouts-load-shedding]])." }
        ] },
        { t: 'table', head: ['Question', 'Guidance'], rows: [
          ['Should rejections by an open breaker be retried?', 'No. Treat \"call not permitted\" as non-retryable inside the retry policy, otherwise retries spin or wait pointlessly.'],
          ['Should the retry sit outside or inside the breaker?', 'Outside is typical: each retry passes through the breaker, so once open the remaining attempts fail instantly. Inside makes the breaker count only logical failures.'],
          ['Should the breaker count timeouts?', 'Yes. Timeouts are the main symptom of an unhealthy dependency.'],
          ['Should 4xx count?', 'No, except 429 or 408 if you decide they signal overload.'],
          ['Where does the deadline come from?', 'Propagate the caller\'s remaining time budget; the sum of attempts, backoff and waits must fit inside it.']
        ] },
        { t: 'code', lang: 'java', caption: 'Resilience4j-style decoration: bulkhead, circuit breaker, retry and a fallback around one remote call. Configuration values are illustrative, not recommendations.', code: "CircuitBreakerConfig cbConfig = CircuitBreakerConfig.custom()\n    .slidingWindowType(SlidingWindowType.COUNT_BASED)\n    .slidingWindowSize(20)\n    .minimumNumberOfCalls(10)\n    .failureRateThreshold(50)               // percent\n    .slowCallDurationThreshold(Duration.ofSeconds(2))\n    .slowCallRateThreshold(50)              // percent\n    .waitDurationInOpenState(Duration.ofSeconds(30))\n    .permittedNumberOfCallsInHalfOpenState(3)\n    .ignoreExceptions(BadRequestException.class)   // 4xx is not the dependency's fault\n    .build();\n\nCircuitBreaker breaker = CircuitBreaker.of(\"recs\", cbConfig);\nBulkhead bulkhead = Bulkhead.of(\"recs\",\n    BulkheadConfig.custom().maxConcurrentCalls(30).maxWaitDuration(Duration.ZERO).build());\nRetry retry = Retry.of(\"recs\", RetryConfig.custom()\n    .maxAttempts(3)\n    .intervalFunction(IntervalFunction.ofExponentialRandomBackoff(100, 2.0, 0.5))\n    .ignoreExceptions(CallNotPermittedException.class, BulkheadFullException.class)\n    .build());\n\nSupplier<List<Item>> call = () -> recsClient.fetch(userId);   // client has its own 800 ms timeout\nSupplier<List<Item>> guarded = Decorators.ofSupplier(call)\n    .withBulkhead(bulkhead)\n    .withCircuitBreaker(breaker)\n    .withRetry(retry)\n    .withFallback(List.of(CallNotPermittedException.class, BulkheadFullException.class,\n                          TimeoutException.class), e -> bestSellers.get())\n    .decorate();" }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and tuning',
      blocks: [
        { t: 'compare', title: 'Aggressive vs conservative breaker', items: [
          { name: 'Trips early (low threshold, short window)', pros: ['Protects resources quickly; shorter exposure to a bad dependency.'], cons: ['False positives on blips; flapping between open and closed; rejects healthy traffic.'], useWhen: 'Optional, expendable dependencies with good fallbacks.' },
          { name: 'Trips late (high threshold, long window)', pros: ['Tolerates noise; fewer needless rejections.'], cons: ['More wasted calls and blocked resources before it opens; slower protection.'], useWhen: 'Critical dependencies with no useful fallback, where rejecting is itself an outage.' }
        ] },
        { t: 'list', ordered: false, items: [
          "**Wait duration too short** and the breaker hammers a recovering dependency with trials; **too long** and you reject healthy traffic after recovery. Some libraries support exponentially growing open durations. Add jitter so many instances do not probe in lockstep.",
          "**Half-open trial size.** Few trial calls mean slow, noisy closing; many mean a recovering service is flooded. With 100 instances each sending 3 trial calls, the dependency sees 300 trials, so make it modest.",
          "**Per-instance state.** Each caller instance has its own breaker. They open at slightly different times and the recovering dependency sees a staggered return, which is usually a good thing. A shared (distributed) breaker adds a coordination dependency and rarely pays off.",
          "**Low traffic.** With 5 calls per minute a 20-call window takes minutes to fill. Use time-based windows with a minimum call count, or accept that the breaker reacts slowly.",
          "**Cost of rejecting healthy traffic.** When a breaker opens because of a transient spike, you deliberately fail requests that might have succeeded. That is the trade for protecting resources, so tie thresholds to what the dependency's SLO and your own SLO tolerate ([[slo-sla-sli]]).",
          "**Hidden failures.** A breaker plus fallback can hide a degraded dependency from users and from your SLI. Emit metrics and alerts on state changes and fallback rates ([[observability]])."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'In real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Netflix Hystrix** popularised circuit breakers, thread-pool bulkheads, fallbacks and a real-time dashboard in the JVM ecosystem. It is now in maintenance mode and Netflix recommends other approaches; its ideas live on in the libraries below.",
          "**Resilience4j** is the common Java successor: CircuitBreaker, Bulkhead (semaphore and thread-pool), Retry, RateLimiter and TimeLimiter modules, composable with Spring Boot and Micrometer metrics.",
          "**Polly** (.NET) provides retry, circuit breaker, timeout, bulkhead isolation and fallback policies composed into pipelines.",
          "**Envoy and Istio** implement resilience in the proxy: Envoy's circuit breaking is concurrency limits (maximum connections, pending requests, requests and retries per cluster), and its outlier detection ejects individual hosts after consecutive errors. The semantics differ from a classic open/half-open breaker, which is a common interview confusion ([[service-mesh]]).",
          "**Martin Fowler's** CircuitBreaker bliki entry and Michael Nygard's book *Release It!* introduced the pattern to many teams; Nygard's stability patterns (timeouts, circuit breaker, bulkheads, fail fast) are the origin of this vocabulary.",
          "**Cloud services** apply bulkheads continuously: separate queues and pools per customer class, per-account throttles, and cell architectures ([[failure-modes-spof]]). SDK clients and gateways increasingly ship client-side breaker and retry-quota features ([[api-gateway]])."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Circuit breakers are a favourite follow-up whenever a design has service-to-service calls, third-party APIs (payments, SMS, maps) or fan-out to several backends. Bring them up unprompted when you talk about failure handling, and tie them to timeouts, retries and degradation." },
        { t: 'callout', kind: 'interview', title: 'The 30-second spoken answer', text: "\"I wrap each remote dependency in a timeout, a bulkhead and a circuit breaker. The bulkhead caps concurrent calls to that dependency, say 30 of our 200 threads, so a slow service cannot starve everything else. The breaker tracks the failure and slow-call rate over a window; above, say, 50 percent it opens and calls fail immediately instead of waiting, which protects both sides. After about 30 seconds it goes half-open and lets a few trial calls through; if they succeed it closes. While open I return a fallback, such as cached data or a degraded response, for reads, and a fast clean error for writes.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**\"How is a breaker different from a retry?\"** Retry says try again; breaker says stop trying. Retries without a breaker make overload worse ([[retries-backoff-jitter]]).",
          "**\"What does half-open do and why not just close after the wait?\"** Closing immediately would send the full load to a possibly still-broken dependency; half-open probes with a few calls first.",
          "**\"How would you pick the thread pool size?\"** Little's law: concurrency = rate x latency, plus headroom; verify under load; monitor rejections.",
          "**\"What about a dependency with no fallback, like payments?\"** Fail fast with a clear error and a retry-after, protect the service with a bulkhead, queue or retry asynchronously with idempotency ([[idempotency-exactly-once]]).",
          "**\"Library or service mesh?\"** Mesh gives uniform policy and per-host ejection with no code change but cannot provide semantic fallbacks; library gives fallbacks and per-operation tuning. Many teams use both, taking care not to double up retries."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What SDE-2 answers add', text: "Quote the thread-exhaustion arithmetic. Say what counts as a failure (timeouts and 5xx yes, 4xx no) and include slow calls. Discuss tuning (minimum calls, wait with jitter, trial count) and the risk of hiding failures behind fallbacks. Distinguish Envoy's concurrency-limit style breaking from a state-machine breaker." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**No timeout under the breaker.** Without a timeout a hung call never registers as a failure, the breaker never opens and the threads stay stuck.",
          "**Counting client errors (4xx) as failures.** One buggy caller opens the breaker for everyone.",
          "**One global breaker for everything.** An unhealthy low-value endpoint takes down calls to healthy endpoints on the same service.",
          "**Thread pools sized by feel.** Too big gives no isolation, too small rejects normal traffic. Derive from rate x latency and verify under load.",
          "**Fallbacks that call another network service**, or that were never tested. They fail together with the original.",
          "**Retry inside and outside the breaker both configured**, multiplying attempts ([[retries-backoff-jitter]]).",
          "**No visibility.** If nobody sees the breaker open, an outage can last for days behind a quiet fallback. Alert on state transitions and on fallback rate.",
          "**Assuming the breaker fixes overload.** It protects against sustained failure but cannot create capacity. For overload you also need load shedding and backpressure ([[timeouts-load-shedding]], [[dead-letter-backpressure]]).",
          "**Same breaker name or shared state across instances by accident**, or breaker state lost on every deploy, which resets protection at the worst time."
        ] }
      ]
    }
  ],
  takeaways: [
    "A circuit breaker has three states: closed (count outcomes), open (fail immediately, do not call the dependency), half-open (a few trial calls decide whether to close or re-open).",
    "Calling a slow dependency is dangerous because blocked calls hold threads: concurrency = rate x latency, so 1,000 rps at a 5 s timeout wants 5,000 threads, far more than a typical 200-thread service has.",
    "Trip on failure rate and slow-call rate over a window with a minimum number of calls; count timeouts and 5xx, not 4xx; add jitter to open durations and keep half-open trial counts small.",
    "A bulkhead caps concurrent use of a resource per dependency (thread-pool for strong isolation, semaphore for low overhead); size it from Little's law plus headroom and let excess calls fail fast.",
    "Order the stack as fallback, retry, circuit breaker, bulkhead, timeout around the call, and never retry rejections from an open breaker or full bulkhead.",
    "Fallbacks (cache, default, degraded feature) suit reads and optional features; writes usually need a fast clean error. Keep fallbacks local, simple and tested.",
    "Hystrix popularised these patterns and is in maintenance mode; Resilience4j, Polly and service-mesh features such as Envoy outlier detection and concurrency limits are the current tools."
  ],
  interviewQuestions: [
    { q: 'Explain the circuit breaker pattern and design one for a call to a third-party payment API.', level: 'SDE-2', hint: 'States, thresholds, failures, fallback.', answer: [
      'Closed counts outcomes in a sliding window; above a failure or slow-call threshold (e.g. 50 percent of the last 20 calls, minimum 10) it opens and rejects calls immediately; after a wait (30 s with jitter) it goes half-open and allows a few trial calls to decide.',
      'Count timeouts, connection errors and 5xx, not 4xx such as card declined or validation errors.',
      'Pair with a timeout from the provider p99, a bulkhead of concurrent calls, and retries only with an idempotency key.',
      'No fake fallback for capturing money: return a clear error or queue the request for asynchronous processing, and alert on state changes.'
    ] },
    { q: 'A recommendation service that checkout optionally calls becomes slow, and checkout latency spikes and then fails. What happened and how do you prevent it?', level: 'SDE-2', hint: 'Thread exhaustion, isolation.', answer: [
      'Calls to recommendations hang up to the timeout; by Little\'s law they occupy rate x timeout threads, exhausting the shared pool so checkout cannot get a thread.',
      'Prevent: a short timeout, a bulkhead limiting recommendations to a small pool, a breaker that opens and returns a default list, and treating recommendations as a soft dependency.',
      'Size the bulkhead from rate x normal latency plus headroom, and verify with a load test where the dependency is slowed.',
      'Add metrics and alerts for rejections and fallback rate.'
    ] },
    { q: 'What is the difference between a thread-pool bulkhead and a semaphore bulkhead? When would you choose each?', level: 'SDE-2', hint: 'Who holds the thread while the call runs.', answer: [
      'Thread-pool: calls run on a dedicated pool, so the request thread is released or bounded; strong isolation of hung calls, but overhead, context propagation and tuning.',
      'Semaphore: a counter caps concurrent calls on the caller thread; cheap and simple but a hung call still occupies the caller thread unless a timeout exists.',
      'Use thread pools for unreliable blocking remote calls; semaphores for fast calls, async/reactive code or when overhead matters.',
      'In both cases excess calls are rejected immediately rather than queued indefinitely.'
    ] },
    { q: 'How does the half-open state work and what can go wrong with it at scale?', level: 'SDE-3', hint: 'Many instances probing at once.', answer: [
      'After the open wait, a limited number of calls are allowed; if enough succeed the breaker closes, if one or more fail it re-opens with a fresh wait.',
      'At scale, every instance has its own breaker: 100 instances times 3 trial calls is 300 probes, and synchronised timers make them arrive together, so add jitter to the wait and keep trials small.',
      'Closing too eagerly floods a recovering dependency; closing too slowly rejects healthy traffic.',
      'Consider gradual ramp-up (admit an increasing percentage) and combine with load shedding on the dependency.'
    ] }
  ],
  quiz: [
    { q: 'A service has 100 request threads and handles 500 requests per second. Each request calls a dependency that normally takes 40 ms. The dependency starts hanging until the 3 s timeout, with no breaker or bulkhead. What happens?', options: ['Nothing, 100 threads cover 500 rps', 'Within about 0.2 seconds all threads are blocked, since 500 rps x 3 s = 1,500 concurrent calls are wanted; the whole service stalls', 'Only requests to the dependency fail; other endpoints are unaffected', 'The timeout fires and frees the threads immediately'], answer: 1, explain: 'Normal concurrency is 500 x 0.04 = 20 threads, which is fine. At 3 s per call, demand is 1,500 concurrent calls versus 100 threads, which fill in 100/500 = 0.2 s. Because threads are shared, unrelated endpoints starve too. The timeout bounds each call to 3 s but does not prevent exhaustion at this arrival rate.' },
    { q: 'A breaker is configured to open at a 50% failure rate with no minimum number of calls. Right after a deploy, the first request fails. What happens?', options: ['Nothing, 1 failure is below the threshold', 'The breaker moves to half-open', 'It waits for 100 calls by default in all libraries', 'The failure rate is 1/1 = 100%, so the breaker opens immediately and rejects traffic'], answer: 3, explain: 'Without a minimum call count, a tiny sample gives extreme percentages. That is why breakers require a minimum number of calls before evaluating. Defaults differ between libraries, so check yours rather than assuming.' },
    { q: 'The breaker for the inventory service is open. Your retry policy is configured outside the breaker and retries on any exception. What is the best practice?', options: ['Treat the rejection as non-retryable and go straight to fallback or error', 'Retry the call-not-permitted exception 3 times with backoff', 'Disable the breaker during retries', 'Increase the retry count to wait out the open period'], answer: 0, explain: 'An open breaker means the system already decided the dependency is unhealthy. Retrying rejections just adds delay and wasted work. Configure the retry to ignore call-not-permitted and bulkhead-full exceptions and move to the fallback.' },
    { q: 'Which choice is the most appropriate fallback when the fraud-scoring service is unavailable for a low-value purchase?', options: ['Retry fraud scoring in a tight loop until it answers', 'Approve the order with a conservative local rule (for example amount limits), flag it for later asynchronous review, and record the degraded decision', 'Return an error for every purchase', 'Skip all payment validation'], answer: 1, explain: 'A local, simple rule with later review keeps the business running at bounded risk. Tight retry loops hammer a failing service; failing everything may be right for high-value cases but is not the best default for low-value purchases; skipping payment validation is unsafe.' },
    { q: 'Which statement about Envoy "circuit breaking" is accurate?', options: ['It is identical to the closed/open/half-open state machine in Hystrix', 'It only applies to gRPC', 'It enforces concurrency limits such as maximum connections, pending requests, requests and retries per cluster, and is complemented by outlier detection to eject bad hosts', 'It retries failed requests automatically in all cases'], answer: 2, explain: 'Envoy documents circuit breaking as limits on concurrent resources, rejecting excess with fast failures, which acts like a bulkhead. Per-host ejection is the separate outlier detection feature. It is not a time-based open/half-open state machine, so do not equate them in an interview.' },
    { q: 'A thread-pool bulkhead of 30 for the recommendations service is full and rejecting 350 calls/s while the dependency is slow. How should this be viewed?', options: ['A bug; the pool should be increased to 400', 'Working as designed: the failure is contained to 30 threads and the rejected calls get the fallback quickly, leaving threads for other work', 'Proof that the service needs more CPU', 'A reason to remove the bulkhead'], answer: 1, explain: 'The purpose of the bulkhead is to bound the damage a slow dependency can do. Increasing the pool to 400 would bring back the exhaustion problem. Rejections should be monitored, but during a dependency incident they show the protection is working.' }
  ],
  flashcards: [
    { front: 'Circuit breaker states', back: 'Closed: calls pass and outcomes are counted. Open: calls fail immediately without contacting the dependency. Half-open: a few trial calls decide whether to close or re-open.' },
    { front: 'What should trip a breaker?', back: 'Failure rate (timeouts, connection errors, 5xx) and slow-call rate over a sliding window with a minimum call count. Not 4xx client errors.' },
    { front: 'Why is a hung dependency so dangerous?', back: 'Blocked calls hold threads: concurrency = rate x latency. 1,000 rps at 5 s wants 5,000 threads, exhausting a typical pool and starving unrelated work.' },
    { front: 'Bulkhead', back: 'A cap on how much of a resource (threads, connections, queue slots) one dependency or workload can use, so its failure cannot starve others. Named after ship compartments.' },
    { front: 'Thread-pool vs semaphore bulkhead', back: 'Thread-pool: dedicated pool, strongest isolation, more overhead. Semaphore: concurrency counter on the caller thread, cheap, weaker against truly hung calls without a timeout.' },
    { front: 'Sizing a bulkhead', back: 'Concurrency = request rate x latency (Little\'s law), plus headroom for spikes. 400 rps x 50 ms = 20, so about 30. Verify with load tests and watch rejections.' },
    { front: 'Fallback options', back: 'Cached data, default value, degraded feature, queue for later, alternate provider, or a fast clear error. Suit reads and optional features; keep them local and tested.' },
    { front: 'Recommended nesting order', back: 'Fallback, retry, circuit breaker, bulkhead, timeout, then the call. Never retry rejections from an open breaker or full bulkhead.' },
    { front: 'Why half-open instead of closing after the wait?', back: 'To probe a possibly still-broken dependency with a few calls before sending full load; a failure re-opens the breaker.' },
    { front: 'Hystrix vs Resilience4j vs Envoy', back: 'Hystrix: pioneering JVM library, now in maintenance mode. Resilience4j: modern composable Java successor. Envoy: proxy-level concurrency limits plus outlier detection, no code change.' }
  ],
  resources: [
    { title: 'CircuitBreaker (bliki)', url: 'https://martinfowler.com/bliki/CircuitBreaker.html', type: 'article', author: 'Martin Fowler', why: 'Short, clear introduction to the three-state pattern and why monitoring it matters.', free: true },
    { title: 'Resilience4j CircuitBreaker documentation', url: 'https://resilience4j.readme.io/docs/circuitbreaker', type: 'docs', author: 'Resilience4j', why: 'Exact configuration options: sliding windows, slow-call thresholds, half-open behaviour.', free: true },
    { title: 'Circuit Breaker pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/circuit-breaker', type: 'docs', author: 'Microsoft', why: 'Pattern description with considerations, including combining with retry.', free: true },
    { title: 'Bulkhead pattern (Azure Architecture Center)', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/bulkhead', type: 'docs', author: 'Microsoft', why: 'How and why to partition resources per consumer or dependency.', free: true },
    { title: 'Netflix Hystrix wiki', url: 'https://github.com/Netflix/Hystrix/wiki', type: 'repo', author: 'Netflix', why: 'The original thread-pool isolation and fail-fast design and rationale; note the maintenance-mode status.', free: true },
    { title: 'Envoy: circuit breaking', url: 'https://www.envoyproxy.io/docs/envoy/latest/intro/arch_overview/upstream/circuit_breaking', type: 'docs', author: 'Envoy project', why: 'How a mesh proxy implements concurrency limits as circuit breaking.', free: true }
  ],
  viz: ['circuit-breaker']
});
