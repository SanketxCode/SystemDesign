SDH.addTopic({
  id: 'timeouts-load-shedding',
  track: 'reliability',
  kind: 'concept',
  title: 'Timeouts, Deadlines & Load Shedding',
  subtitle: 'Bound how long you wait, tell downstream how long they have, and refuse work you cannot finish so the work you accept still succeeds.',
  level: 2,
  minutes: 33,
  importance: 2,
  tags: ['timeouts', 'deadlines', 'load-shedding', 'admission-control', 'hedged-requests', 'graceful-degradation', 'overload', 'backpressure'],
  prereqs: ['failure-modes-spof', 'retries-backoff-jitter'],
  related: ['circuit-breaker-bulkhead', 'rate-limiting-algorithms', 'dead-letter-backpressure', 'auto-scaling', 'capacity-planning', 'api-gateway', 'grpc-protobuf', 'observability', 'slo-sla-sli'],
  summary: "Every remote call needs a timeout, and the timeouts across a call chain must fit inside one end-to-end deadline that is propagated downstream. Under overload, a server that tries to serve everything serves nobody: queues grow, latency explodes and clients give up before the work completes. Load shedding and admission control reject excess work early and cheaply, ideally lowest priority first, so the accepted work stays within its deadline. Hedged requests and graceful degradation handle the tail and the shortfall.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the restaurant that never says no',
      blocks: [
        { t: 'p', text: "A restaurant seats 40 people and can serve 40 meals an hour. On a Saturday night 60 people an hour arrive. A restaurant that refuses nobody takes every order, the kitchen falls behind, and by 9 p.m. the wait for food is two hours. Customers leave before their food arrives, the kitchen cooks meals nobody eats, and in the end the restaurant serves **fewer** meals than its normal 40. A restaurant that says \"there is a 30 minute wait, or come back tomorrow\" to the 20 extra people serves its 40 well. Turning people away early is what keeps the service working for the rest." },
        { t: 'p', text: "Software behaves the same way, with an extra twist: the diners keep standing at the door, tapping their watches and ordering again. Three ideas fix the problem, and they belong together." },
        { t: 'list', ordered: false, items: [
          "**Timeouts**: never wait forever. Decide how long an answer is still useful and give up after that.",
          "**Deadlines**: a request has one total time budget, carried along with it through every hop so that every service knows how much time is left and stops working when the answer is no longer wanted.",
          "**Load shedding and admission control**: when demand exceeds capacity, deliberately reject some work, fast and cheaply, so the rest completes within its deadline."
        ] },
        { t: 'callout', kind: 'note', title: 'Why overload is different from other failures', text: "Most failures reduce capacity. Overload is a failure of **demand exceeding capacity**, and it is self-reinforcing: slower responses cause timeouts, timeouts cause retries, retries add demand ([[retries-backoff-jitter]], [[failure-modes-spof]]). Past the saturation point throughput does not plateau, it falls. That collapse is what these techniques prevent." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: timeouts, choosing them and what they mean',
      blocks: [
        { t: 'h', text: 'The default is usually dangerous' },
        { t: 'p', text: "Many HTTP clients and database drivers have **no timeout by default**, or one measured in minutes. A single hung connection then holds a thread forever. Setting an explicit timeout on every remote call, every database query and every queue wait is the cheapest reliability improvement there is." },
        { t: 'table', head: ['Timeout type', 'What it bounds', 'Typical order of magnitude'], rows: [
          ['Connect timeout', 'Establishing the TCP (and TLS) connection', 'Tens to hundreds of ms within a datacentre; 1 to 3 s over the internet ([[tcp-udp]])'],
          ['Request / read timeout', 'Waiting for a response after sending the request', 'A small multiple of the dependency\'s tail latency'],
          ['Pool acquire timeout', 'Waiting for a connection or thread from a pool', 'Very short (tens of ms) so that overload fails fast instead of queueing'],
          ['Idle timeout', 'Keeping unused connections open', 'Seconds to minutes; must be shorter than the idle timeout of proxies and load balancers in between'],
          ['Overall deadline', 'The entire operation, including retries', 'Set from the user\'s patience and the SLO ([[slo-sla-sli]])']
        ] },
        { t: 'h', text: 'Picking a number from latency percentiles' },
        { t: 'p', text: "Too short and you fail healthy requests (false timeouts) and trigger retries. Too long and you hold resources and make users wait for answers that will never come. The principled method uses the dependency's **latency distribution**: pick the percentile whose false-timeout rate you can accept, and add margin." },
        { t: 'calc', title: 'Choosing a timeout for a dependency', lines: [
          { label: 'Measured latency p50', expr: 'median', result: '20 ms' },
          { label: 'p99', expr: '99% of calls faster', result: '120 ms' },
          { label: 'p99.9', expr: '99.9% of calls faster', result: '300 ms' },
          { label: 'Timeout at p99 (120 ms)', expr: '1% of healthy calls time out', result: '1 in 100 healthy calls fail needlessly: too tight' },
          { label: 'Timeout at p99.9 (300 ms)', expr: '0.1% false timeouts', result: 'acceptable if the call is retried safely' },
          { label: 'Add margin for jitter and GC (say 1.5x p99.9)', expr: '300 x 1.5', result: '~450 ms chosen' },
          { label: 'Resource cost of the choice at 1,000 rps during a hang', expr: '1,000 x 0.45 s', result: '~450 threads or connections held' }
        ], note: "A common rule of thumb is a timeout of roughly 2 to 5 times p99, or around p99.9, but the real constraint is the trade-off in the last row. If holding 450 calls open is more than you can afford, you need a shorter timeout, a bulkhead ([[circuit-breaker-bulkhead]]), or both. Revisit timeouts when latency distributions change; a timeout copied from a different service is a guess." },
        { t: 'h', text: 'A timeout is not a cancellation' },
        { t: 'p', text: "When the client times out, the server may still be working on the request, and may even complete it. For writes this is the ambiguous-outcome problem: use idempotency ([[idempotency-exactly-once]]). For reads it is wasted work that keeps the server busy for a caller who has gone. Good frameworks propagate **cancellation** so the server notices the client has left (gRPC cancels the call context; HTTP servers can observe a closed connection) and stops. If your handlers ignore cancellation, an overloaded server keeps processing abandoned requests, one of the engines of metastable collapse." }
      ]
    },
    {
      id: 'deadlines',
      title: 'Deadline propagation: one budget, many hops',
      blocks: [
        { t: 'p', text: "Per-hop timeouts alone are a poor model of a call chain. Consider client -> gateway -> service A -> service B -> database. If every hop independently waits 5 seconds, then B can still be working on a query at second 14 for a client that gave up at second 5. Worse, nested timeouts that are not ordered correctly make the caller give up *before* the callee, so the callee's work is wasted and the caller's retry doubles the load." },
        { t: 'p', text: "A **deadline** is an absolute point in time (or equivalently the remaining time budget) by which the whole request must finish. It is set at the edge from the user's patience, then **passed along with each call**. Every hop computes remaining = deadline - now, uses it as its own timeout, passes the smaller remainder on, and **refuses to start work** if there is not enough time left to do something useful. gRPC has this built in: a client sets a deadline, it travels as the `grpc-timeout` header and each server sees the remaining time ([[grpc-protobuf]]). For HTTP you carry a header such as an absolute timestamp or remaining milliseconds, converting to local time carefully because of clock skew ([[time-and-clocks]]); remaining-time headers avoid cross-machine clock comparison." },
        { t: 'sequence', caption: 'A 3,000 ms end-to-end deadline travelling down the chain. B sees only 900 ms left, so it skips an optional call instead of starting it; each caller stops waiting when the budget is gone.', actors: [{ id: 'c', label: 'Client' }, { id: 'g', label: 'Gateway' }, { id: 'a', label: 'Service A' }, { id: 'b', label: 'Service B' }], steps: [
          { from: 'c', to: 'g', text: 'request, budget 3,000 ms' },
          { from: 'g', to: 'a', text: 'call A, remaining 2,950 ms', note: 'gateway used 50 ms' },
          { from: 'a', to: 'a', text: 'local work and cache miss: 1,200 ms', note: 'A used 1,200 ms' },
          { from: 'a', to: 'b', text: 'call B with a 900 ms budget', note: 'A had 1,750 ms left and keeps 850 ms for its own work' },
          { from: 'b', to: 'b', text: 'remaining 900 ms: skip optional enrichment, run core query only' },
          { from: 'b', to: 'a', text: 'result in 400 ms', dashed: true },
          { from: 'a', to: 'g', text: 'response', dashed: true },
          { from: 'g', to: 'c', text: '200 OK within 3,000 ms', dashed: true }
        ] },
        { t: 'h', text: 'Rules for timeouts across a chain' },
        { t: 'list', ordered: true, items: [
          "**Outer timeouts are longer than inner ones**, by the time the outer layer needs for its own work and for a reply. Gateway 3 s > service A 2.5 s > service B 1.5 s > database 1 s. If the inner is longer than the outer, the outer retries while the inner is still working.",
          "**Retries consume the same budget.** Three attempts with a 1 s per-attempt timeout need over 3 s plus backoff; make sure that fits the deadline, or reduce attempts ([[retries-backoff-jitter]]).",
          "**Do not start what you cannot finish.** If the remaining budget is less than the typical latency of the next call, fail immediately with a deadline-exceeded error rather than add load for an answer nobody will see.",
          "**Cancel downstream work** when the deadline passes or the client disconnects.",
          "**Make the budget visible**: log remaining time and emit metrics for deadline-exceeded errors per hop to find where time disappears ([[observability]])."
        ] }
      ]
    },
    {
      id: 'tail',
      title: 'The tail: hedged requests',
      blocks: [
        { t: 'p', text: "Fan-out makes tails matter. If a page request calls 100 backends and each is slow 1 percent of the time, the chance at least one is slow is 1 - 0.99^100 = 63 percent. The user's latency is that of the slowest. Dean and Barroso's *The Tail at Scale* describes two tactics against slow-but-not-dead replicas." },
        { t: 'list', ordered: false, items: [
          "**Hedged requests**: send the request to one replica; if no response arrives within a short delay (say the observed p95 latency), send a second copy to another replica and use whichever answers first, cancelling the other. Because only the slowest few percent of requests trigger a second copy, the extra load is small. The paper reports a large reduction in 99.9th percentile latency in a BigTable benchmark for only a few percent more requests; treat the exact figures as illustrative of the shape rather than a promise.",
          "**Tied requests**: send to two replicas at once, each told about the other, so the first one to start work tells the other to cancel; this removes most of the duplicated execution."
        ] },
        { t: 'calc', title: 'Hedging arithmetic', lines: [
          { label: 'Replica latency: p50 10 ms, p95 40 ms, p99 400 ms (a slow node or GC)', expr: 'measured', result: 'long tail' },
          { label: 'Hedge after p95 (40 ms)', expr: 'about 5% of requests send a second copy', result: '+5% load' },
          { label: 'A hedged request is slow only if BOTH copies are slow', expr: '1% x 1% (if independent)', result: '~0.01% beyond 400 ms instead of 1%' },
          { label: 'Result for the user', expr: 'p99 falls from 400 ms to under 80 ms (40 ms wait + second copy)', result: 'tail latency cut at least 5x for 5% extra load' }
        ], note: "Independence is the assumption: if both replicas are slow for the same reason (overload, a shared dependency) hedging just doubles the load and makes things worse. So hedge only idempotent reads, cap hedges with a budget (a few percent), and stop hedging when the system is overloaded or the retry budget is spent." },
        { t: 'callout', kind: 'warn', title: 'Hedging is retry with a different trigger', text: "A hedge is a speculative retry sent before failure. It has all the risks of retries (idempotency, amplification) and none of the failure-triggered backoff. Count hedges inside the same retry budget." }
      ]
    },
    {
      id: 'shedding',
      title: 'Load shedding and admission control',
      blocks: [
        { t: 'h', text: 'What goes wrong without it' },
        { t: 'calc', title: 'Overload without and with shedding', lines: [
          { label: 'Capacity of the service', expr: '1,000 requests/s', result: '1,000 rps' },
          { label: 'Offered load during a spike', expr: '1,500 requests/s', result: '1,500 rps' },
          { label: 'Without shedding: queue grows by', expr: '1,500 - 1,000', result: '+500 requests per second' },
          { label: 'After 10 s the queue holds', expr: '500 x 10', result: '5,000 waiting requests' },
          { label: 'Wait time for the newest request (Little\'s law)', expr: '5,000 / 1,000 rps', result: '5 s and growing' },
          { label: 'Client timeout is 2 s: from now on, almost every served request has already been abandoned', expr: 'goodput', result: '~0 useful responses despite 1,000 rps of work' },
          { label: 'With shedding at the door: accept 1,000, reject 500 in under a millisecond', expr: 'queue stays small', result: '1,000 rps of timely, useful responses; 500 fast errors' }
        ], note: "The server is 100 percent busy in both cases. Without shedding it is busy producing responses that no one is waiting for; with shedding it is busy doing useful work. This is why load shedding preserves **goodput** (useful completed work) even when throughput is saturated." },
        { t: 'p', text: "**Load shedding** means deliberately rejecting some requests when the system is overloaded. **Admission control** is the mechanism that decides, at the front of the system, which requests may enter. Shedding must be **cheap**: the rejection path should cost far less than serving the request (check a counter, return a canned 503), otherwise shedding itself consumes the capacity you are trying to protect." },
        { t: 'h', text: 'How to decide when to shed' },
        { t: 'table', head: ['Signal / method', 'How it works', 'Notes'], rows: [
          ['Static concurrency limit', 'Reject when in-flight requests exceed N', 'Simple; N must be measured (capacity x latency), goes stale as the workload changes'],
          ['Adaptive concurrency limit', 'Raise the limit while latency is flat, lower it when latency rises (TCP-style AIMD or gradient algorithms)', 'Netflix open-sourced a concurrency-limits library; Envoy has an adaptive concurrency filter. Self-tuning, but needs a good latency signal'],
          ['Queue depth or queue time', 'Reject or drop when requests have waited more than a threshold', 'Controlled Delay (CoDel) style: bound the time spent in the queue, not just its size'],
          ['CPU or memory utilisation', 'Shed when a resource passes a threshold', 'Easy but laggy; fine as a backstop'],
          ['Deadline awareness', 'Drop requests whose deadline has already passed or cannot be met', 'Almost free and always correct: no one is waiting for those answers'],
          ['Per-client quota', 'Rate limit each caller ([[rate-limiting-algorithms]])', 'Fairness, not overload protection. Shedding is global, rate limiting is per client']
        ] },
        { t: 'h', text: 'Which requests to shed: priority' },
        { t: 'p', text: "Not all requests are equal. Dropping a health check or a checkout is much worse than dropping a prefetch or an analytics beacon. Mature systems classify traffic and shed the **least important first**. Google's SRE book describes request criticality levels (such as critical-plus, critical, sheddable-plus and sheddable) that propagate through RPCs so that downstream services can shed sheddable work first. A simple scheme:" },
        { t: 'table', head: ['Priority', 'Examples', 'Shed at'], rows: [
          ['P0 critical', 'Checkout, payments, login, health checks', 'Last: only when the system is nearly dead'],
          ['P1 important', 'Browse, search, order status', 'After P3 and P2 are gone'],
          ['P2 degradable', 'Recommendations, personalisation, thumbnails', 'Early: degrade instead of failing'],
          ['P3 background', 'Prefetch, analytics beacons, batch jobs, crawlers', 'First: at the first sign of pressure']
        ], caption: 'Shed from the bottom of the table up. Mark priority at the edge and propagate it in a header so every hop applies the same policy.' },
        { t: 'diagram', dir: 'LR', caption: 'Admission control at the front: classify, check capacity signals, then admit or reject. Rejection is cheap and tells the client how to behave.', nodes: [
          { id: 'cl', label: 'Clients', kind: 'client' },
          { id: 'ac', label: 'Admission control', kind: 'gateway', sub: 'priority + limits' },
          { id: 'q', label: 'Bounded queue', kind: 'queue', sub: 'drop if wait > deadline' },
          { id: 'w', label: 'Workers', kind: 'worker', sub: 'at most N in flight' },
          { id: 'rej', label: '503 + Retry-After', kind: 'external', sub: 'fast rejection' },
          { id: 'sig', label: 'Latency / queue signals', kind: 'service' }
        ], edges: [
          { from: 'cl', to: 'ac' },
          { from: 'ac', to: 'q', label: 'admit' },
          { from: 'q', to: 'w' },
          { from: 'ac', to: 'rej', label: 'shed low priority first', dashed: true },
          { from: 'w', to: 'sig' },
          { from: 'sig', to: 'ac', label: 'adjust limit', dashed: true }
        ] },
        { t: 'h', text: 'Queues: bounded, and last-in first-out under stress' },
        { t: 'p', text: "An unbounded queue turns overload into unbounded latency. Always **bound the queue**, and size it so that a request at the back can still be served within its deadline (queue length < capacity x deadline). Under overload, serving **newest first (LIFO)** can help: the oldest requests are the likeliest to have been abandoned, so serving them wastes work, while the freshest still have time. Some systems combine FIFO in normal conditions with a switch to LIFO when the queue is long, and drop entries older than the deadline ([[message-queues]], [[dead-letter-backpressure]])." },
        { t: 'viz', id: 'consumer-lag-backpressure', caption: 'Push the producer rate above the consumer rate and watch lag build; then apply backpressure and see how bounding the queue changes the outcome. The same logic governs a request queue in front of a service.' },
        { t: 'h', text: 'Telling the client: signals and backpressure' },
        { t: 'list', ordered: false, items: [
          "Return **503 Service Unavailable** (server overloaded) or **429 Too Many Requests** (this client exceeded its quota), with `Retry-After` when you can estimate it. A distinct 'overloaded, do not retry' marker helps clients avoid piling on ([[retries-backoff-jitter]]).",
          "In gRPC use `RESOURCE_EXHAUSTED` or `UNAVAILABLE` with retry-pushback metadata; a mesh or client library can honour it.",
          "**Backpressure** pushes the signal up the chain: a bounded queue that blocks or rejects producers, TCP flow control, reactive streams demand, consumer-driven pull in Kafka. Every stage should have a limit and a way to tell the previous stage to slow down, otherwise buffering just hides the problem until memory runs out.",
          "**Autoscaling** adds capacity but takes minutes (instances must start and warm up), so shedding covers the gap; do not rely on scale-out alone to handle a sudden 5x spike ([[auto-scaling]], [[capacity-planning]])."
        ] }
      ]
    },
    {
      id: 'degradation',
      title: 'Graceful degradation: do less, not nothing',
      blocks: [
        { t: 'p', text: "Between serving everything and rejecting requests lies a third option: serve **a cheaper version** of the response. Degradation lowers the cost per request so more requests fit in the same capacity, and the user still gets something." },
        { t: 'table', head: ['Degradation', 'Saves', 'Example'], rows: [
          ['Drop optional features', 'Downstream calls and CPU', 'Hide recommendations, reviews, personalisation under load'],
          ['Serve stale or cached data', 'Database or backend load', 'Serve the cached product page for up to 5 minutes longer than normal ([[cache-strategies]])'],
          ['Lower quality', 'CPU, bandwidth', 'Lower image or video bitrate, smaller page size, skip expensive ranking'],
          ['Reduce precision or scope', 'Query cost', 'Return the first 20 search results from one shard group, approximate counts'],
          ['Defer work', 'Peak load', 'Accept the write and process asynchronously via a queue ([[message-queues]])'],
          ['Read-only mode', 'Write path', 'Disable posting while keeping reading available']
        ] },
        { t: 'callout', kind: 'tip', title: 'Make degradation a switch, not an invention', text: "During an incident nobody should write new code. Build degradation levels in advance behind feature flags or config (\"level 1: no recommendations, level 2: cached pages only\"), test them, and trigger them automatically from load signals or by an operator. Brownouts that gradually turn features off are far better than a cliff." },
        { t: 'h', text: 'Putting the pieces in order' },
        { t: 'steps', title: 'Defences against overload, from cheapest to most drastic', items: [
          { title: '1. Timeouts and deadlines', text: "Bound every wait; drop work whose deadline has passed." },
          { title: '2. Bounded queues and bulkheads', text: "Limit in-flight work per dependency and per workload ([[circuit-breaker-bulkhead]])." },
          { title: '3. Graceful degradation', text: "Serve cheaper responses to keep users happy while demand is high." },
          { title: '4. Priority load shedding', text: "Reject sheddable traffic first, with a clear and cheap rejection." },
          { title: '5. Client behaviour', text: "Backoff, jitter and retry budgets so rejected clients do not amplify the problem." },
          { title: '6. Add capacity', text: "Autoscale and failover; this is the slowest lever and cannot be the only one." }
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Short timeouts versus false failures.** Tight timeouts protect resources and tail latency but fail slow-yet-healthy calls, which then retry and add load. Pair them with idempotent retries and budgets.",
          "**Shedding fails real users.** You are choosing to serve 1,000 and reject 500. That is better than failing all 1,500 slowly, but it needs product agreement on who is rejected (priority, tenant tier, region) and clear client behaviour.",
          "**Adaptive limits can oscillate** or misread a latency spike caused by something else (a dependency, GC). Use conservative gain, smoothing, and a floor on the limit.",
          "**Priority inversion.** If a high-priority request depends on a low-priority downstream call that gets shed, the high-priority request fails. Propagate priority and keep critical paths free of sheddable dependencies.",
          "**Shedding at the edge versus at each service.** Edge shedding (gateway, load balancer) is cheap and protects everything behind it but does not know about a single service's internal state; service-level shedding is accurate but costs a request to reach it. Do both ([[api-gateway]], [[load-balancing]]).",
          "**Hidden costs of degradation.** A degraded mode that is not tested may be slower or broken. Exercise it routinely ([[chaos-engineering]])."
        ] },
        { t: 'compare', title: 'Rate limiting vs load shedding', items: [
          { name: 'Rate limiting', pros: ['Per-client fairness and abuse protection.', 'Predictable and easy to explain in an API contract.'], cons: ['Does not know actual system health: a legitimate load spike from many clients can still overload you.', 'Needs per-client state.'], useWhen: 'Protecting against one tenant or client dominating; contract enforcement ([[rate-limiting-algorithms]]).' },
          { name: 'Load shedding', pros: ['Reacts to real saturation signals; protects the whole service.', 'Can prioritise by importance.'], cons: ['Rejects based on server state, so it can feel arbitrary to clients.', 'Needs good signals and cheap rejection.'], useWhen: 'Total demand exceeds capacity regardless of who sends it. Use both together: rate limits for fairness, shedding for survival.' }
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'In real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Google** documents overload handling in the SRE book: per-client quotas, request criticality, client-side adaptive throttling (clients stop sending when their recent accept ratio is low), and graceful degradation. It also describes deadline propagation as standard in its RPC stack, and the hedging techniques of *The Tail at Scale*.",
          "**gRPC** has first-class deadlines and cancellation propagation, which most gRPC clients and servers carry automatically through contexts ([[grpc-protobuf]]).",
          "**Amazon** describes load shedding, timeouts and avoiding retries-at-every-layer in the Builders Library; AWS services expose throttling errors with retry guidance, and SDKs implement backoff and retry quotas.",
          "**Netflix** published a concurrency-limits library applying TCP congestion-control ideas (AIMD, Vegas, gradient) to server request limits, and runs prioritised load shedding at its edge to keep critical playback traffic alive when non-critical traffic overwhelms it.",
          "**Envoy** offers an adaptive concurrency filter, per-route timeouts and retry per-try timeouts, and overload manager actions that shed load based on resource pressure ([[service-mesh]]).",
          "**Kafka and queue-based systems** use consumer-driven pull and bounded buffers as natural backpressure, and consumer lag as the overload signal ([[kafka-deep-dive]], [[dead-letter-backpressure]])."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "These topics surface in any 'what happens at 10x load' or 'a dependency becomes slow' follow-up, and in flash-sale, ticketing and notification designs ([[cs-flash-sale]], [[cs-ticket-booking]], [[cs-notification-system]])." },
        { t: 'callout', kind: 'interview', title: 'The 30-second spoken answer', text: "\"Every remote call gets a timeout chosen from the dependency's p99.9, and the request carries a single deadline that each hop shortens and passes down, so nobody works on an answer the user has already abandoned. At the edge I add admission control: a bounded queue and an adaptive concurrency limit, so when demand exceeds capacity we reject low-priority traffic quickly with a 503 and Retry-After instead of letting queues grow and every request time out. Critical paths like checkout get priority, optional features degrade first, and clients use backoff with jitter so rejected callers do not hammer us. Autoscaling covers the longer term.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**\"How do you choose a timeout?\"** From the latency distribution (around p99.9 plus margin), the cost of holding resources for that long, and the caller's deadline; inner timeouts shorter than outer ones.",
          "**\"What is the difference between load shedding and rate limiting?\"** Per-client fairness versus protecting the service from total overload.",
          "**\"Why not just autoscale?\"** Scale-out takes minutes, spikes arrive in seconds, downstream stores may not scale, and cost is unbounded. Shed in the meantime.",
          "**\"What happens to a request that the server finishes after the client timed out?\"** Wasted work; propagate cancellation and check deadlines before starting expensive steps.",
          "**\"Which requests would you drop first?\"** Lowest priority: background and speculative work, then degradable features, never health checks or checkout."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What SDE-2 answers add', text: "Show the overload arithmetic (queue growth and Little's law wait time) and the goodput collapse. Explain deadline propagation versus independent timeouts and the ordering rule. Mention hedging with its extra-load cost and independence assumption, priority and cheap rejection, and the interplay with retries ([[retries-backoff-jitter]]) and breakers ([[circuit-breaker-bulkhead]])." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**No timeout, or the library default.** Check every client: HTTP, database, cache, message broker, DNS.",
          "**Inner timeout longer than outer timeout.** The caller gives up and retries while the callee continues, doubling the work.",
          "**Same fixed timeout everywhere.** Different dependencies have different latency profiles. A 30 s timeout on a call that normally takes 20 ms hides outages for 30 s.",
          "**Unbounded queues and thread pools.** They convert overload into memory exhaustion and multi-minute latencies.",
          "**Expensive rejection.** If shedding requires authentication, a database lookup or parsing a large body first, it consumes the capacity it protects. Reject at the front.",
          "**Shedding the wrong traffic.** Health checks dropped by an overloaded server cause the load balancer to eject it, worsening the overload for the rest. Never shed health checks and critical-path traffic first.",
          "**Retry-on-shed without backoff.** Clients that get 503 and instantly retry convert shedding into a storm ([[retries-backoff-jitter]]).",
          "**Ignoring cancellation.** Servers that keep working for disconnected clients waste capacity during exactly the times it is scarcest.",
          "**Relying only on CPU utilisation as the overload signal.** Latency, queue time and in-flight concurrency react faster and more directly.",
          "**Untested degradation modes.** A fallback that has never run is a hypothesis."
        ] }
      ]
    }
  ],
  takeaways: [
    "Set an explicit timeout on every remote call; defaults are often infinite. Choose it from the dependency's latency distribution (around p99.9 plus margin) balanced against the cost of holding resources.",
    "A request needs one end-to-end deadline propagated down the chain: each hop uses the remaining time, shrinks it for its own work, refuses to start work it cannot finish and cancels when the caller leaves. Inner timeouts must be shorter than outer ones.",
    "Overload is self-reinforcing: without shedding the queue grows, latency exceeds client timeouts, and goodput collapses to near zero even at 100 percent utilisation.",
    "Load shedding rejects excess work early and cheaply (503 or 429 with Retry-After), preferably lowest priority first, so accepted work finishes within its deadline; admission control uses concurrency limits, queue time and deadlines as signals.",
    "Bound every queue and consider LIFO under overload; apply backpressure so each stage can tell the previous one to slow down.",
    "Hedged requests (a second copy after about p95) cut tail latency for idempotent reads at a few percent extra load, but assume independent slowness and must count against the retry budget.",
    "Graceful degradation (drop optional features, serve stale data, lower quality) reduces cost per request; prepare the levels in advance, behind flags, and test them. Autoscaling is too slow to be the only defence."
  ],
  interviewQuestions: [
    { q: 'Your service handles 1,000 rps. A spike brings 1,500 rps for a minute. Describe what happens without protection and how you would design for it.', level: 'SDE-2', hint: 'Queue growth, Little\'s law, goodput.', answer: [
      'The queue grows by 500 per second; wait time = queue / throughput, so after 10 s it is about 5 s, beyond client timeouts. Clients abandon and retry, throughput stays 1,000 but goodput drops to near zero and the service may fall over.',
      'Add admission control: bounded queue, concurrency limit (static or adaptive) and cheap rejection (503 + Retry-After) so the 1,000 accepted requests are served within the deadline.',
      'Shed lowest priority first, degrade optional features, drop requests whose deadline has passed, and make clients back off with jitter.',
      'Autoscale for sustained growth, knowing it takes minutes; load test the saturation point.'
    ] },
    { q: 'How do you choose timeouts in a chain gateway -> A -> B -> database?', level: 'SDE-2', hint: 'Deadline budget and ordering.', answer: [
      'Set a deadline at the edge from user patience and the SLO (say 3 s) and propagate remaining time on each call (gRPC deadline or a header).',
      'Order timeouts so outer > inner (gateway 3 s, A 2.5 s, B 1.5 s, DB 1 s) leaving time for each hop\'s own work and retries.',
      'Choose each per-call timeout from the callee\'s latency percentile (about p99.9 plus margin) and the resource cost of waiting.',
      'Retries must fit within the remaining budget; skip optional calls when time is short; propagate cancellation.'
    ] },
    { q: 'What is the difference between rate limiting and load shedding, and when do you need both?', level: 'SDE-2', hint: 'Fairness versus survival.', answer: [
      'Rate limiting enforces a per-client or per-tenant quota independent of system health; it is about fairness and abuse protection.',
      'Load shedding reacts to the system\'s own saturation signals (in-flight requests, queue time, latency) and drops some traffic regardless of who sent it, usually by priority.',
      'You need both: quotas stop one client from taking everything, shedding protects against combined demand exceeding capacity (for instance a legitimate flash crowd).',
      'Both should answer with 429 or 503 plus Retry-After so clients can back off.'
    ] },
    { q: 'Explain hedged requests. What are the risks?', level: 'SDE-3', hint: 'Tail latency, extra load, independence.', answer: [
      'Send the request to one replica, and if it has not answered within about the p95 latency send a second copy to another replica; take the first reply and cancel the other. This cuts tail latency for a few percent extra load.',
      'It only works when slowness is independent per replica (bad node, GC pause, queueing), not when the whole system is saturated, where hedging doubles the load.',
      'Only for idempotent, safe reads; budget hedges (a few percent); disable when overloaded or when the retry budget is exhausted.',
      'Tied requests (cancel on start) reduce duplicated execution further.'
    ] }
  ],
  quiz: [
    { q: 'A dependency has p50 = 20 ms, p99 = 120 ms and p99.9 = 300 ms. A team sets its timeout at 100 ms to be safe. What is the main consequence?', options: ['None; shorter timeouts are always safer', 'More than 1 percent of healthy calls fail needlessly and may be retried, adding load', 'The dependency becomes faster', 'The timeout is too long, so resources are held too long'], answer: 1, explain: '100 ms is below p99 (120 ms), so over 1 percent of perfectly healthy calls time out. Those become errors or retries, adding load. Timeouts are a trade-off between false failures and held resources. It would be too long only if the dependency is normally far faster and resources are tight, which is not the argument here.' },
    { q: 'Gateway timeout is 2 s, service A timeout toward B is 5 s. B is slow. What happens?', options: ['The gateway returns an error at 2 s while A is still waiting on B for up to 3 more seconds, wasting work, and the gateway\'s retry doubles the load', 'Everything is cancelled correctly at 2 s', 'A returns early because it knows the gateway\'s timeout', 'B speeds up because of the pressure'], answer: 0, explain: 'Inner timeouts longer than outer ones leave downstream work running for a caller who has left, and the outer retry adds load. Without deadline propagation, A does not know the gateway gave up. Outer timeouts should exceed inner ones, and the deadline should be passed down so work is cancelled.' },
    { q: 'A service with capacity 800 rps receives 1,000 rps for a long period and has a large unbounded FIFO queue. Clients time out after 1 s. What is the most likely outcome?', options: ['Throughput stays at 800 rps and 800 useful responses per second', 'The queue grows by 200 per second, waits quickly exceed 1 s, and most completed responses go to clients that have already left, so useful goodput collapses', 'The queue absorbs the extra load indefinitely', 'Autoscaling immediately resolves it'], answer: 1, explain: 'With demand above capacity, an unbounded FIFO queue accumulates delay. Once the wait passes the client timeout almost everything served is abandoned work. Queues cannot absorb sustained overload, and autoscaling takes minutes. Bounded queues, deadline-aware dropping and shedding keep goodput up.' },
    { q: 'During overload which requests should an admission controller reject first?', options: ['Health checks from the load balancer', 'Checkout requests, since they are the most expensive', 'Low-priority and background work such as prefetches, analytics and crawlers', 'A random mix of everything, to be fair'], answer: 2, explain: 'Priority-based shedding protects what matters most. Rejecting health checks can make the load balancer eject the node and worsen overload; rejecting checkout loses revenue. Random shedding ignores business value, though it is a reasonable fallback when no priorities exist.' },
    { q: 'You hedge reads by sending a second request after p95 latency to another replica. During a database incident all replicas become slow. What do hedges do?', options: ['Cut the tail latency further', 'Add roughly extra load on already saturated replicas and can worsen the incident, so hedging must be budgeted and disabled under overload', 'Nothing, since the first response always wins', 'Fix the incident by distributing load'], answer: 1, explain: 'Hedging assumes independent slowness. When all replicas are slow for a shared reason, the second copies are extra work on saturated systems. Capping hedges with a budget and turning them off when overloaded avoids this. It does not distribute load usefully; it duplicates it.' },
    { q: 'A server rejects overload by first authenticating the request against a database and parsing the full body before returning 503. What is wrong?', options: ['Nothing; correctness requires authentication first', 'The rejection is expensive, so shedding consumes the very capacity it should protect; reject at the front with a cheap check before doing heavy work', 'It should return 200 with an error body', 'It should queue the request instead'], answer: 1, explain: 'Shedding only helps if rejecting costs much less than serving. Heavy pre-checks during overload make the shedding path itself a source of load. Use cheap counters and signals at the edge, then do expensive validation for admitted requests. Queueing would reintroduce unbounded latency.' }
  ],
  flashcards: [
    { front: 'Why set explicit timeouts on every remote call?', back: 'Defaults are often infinite or very long; a hung call holds a thread or connection and propagates failure upstream. Timeouts bound waiting and convert slow into failed so breakers and retries can act.' },
    { front: 'How to choose a timeout value', back: 'From the dependency latency distribution: about p99.9 plus margin (or 2 to 5x p99), checked against the resource cost of waiting that long and the caller deadline. Too tight causes false timeouts and retries.' },
    { front: 'Deadline propagation', back: 'One end-to-end time budget set at the edge and passed on every call; each hop uses the remaining time, refuses to start work it cannot finish, and cancels when the caller leaves. gRPC does this natively.' },
    { front: 'Timeout ordering rule', back: 'Outer timeouts must be longer than inner ones (gateway 3 s > A 2.5 s > B 1.5 s > DB 1 s), otherwise the caller retries while the callee is still working.' },
    { front: 'Load shedding', back: 'Deliberately rejecting excess requests under overload, cheaply and early, so accepted requests finish within their deadlines and goodput is preserved.' },
    { front: 'Goodput vs throughput', back: 'Throughput is work done; goodput is work done that someone still wants. Overloaded unbounded queues keep throughput high and goodput near zero because clients have given up.' },
    { front: 'Admission control signals', back: 'In-flight concurrency limits (static or adaptive), queue time (CoDel-style), expired deadlines, resource pressure. Prefer latency and queue signals over CPU alone.' },
    { front: 'Priority shedding', back: 'Classify requests (critical, important, degradable, background), propagate priority in a header, and shed from the bottom up. Never shed health checks or checkout first.' },
    { front: 'Hedged request', back: 'After about p95 latency send a second copy of an idempotent read to another replica, use the first reply, cancel the other. Cuts tail latency for a few percent extra load; fails if slowness is shared.' },
    { front: 'Rate limiting vs load shedding', back: 'Rate limiting: per-client fairness regardless of health. Load shedding: global protection by system saturation, usually by priority. Use both.' },
    { front: 'Why LIFO under overload', back: 'The oldest queued requests are most likely abandoned by clients; serving newest first spends capacity on requests that still have time, while old entries are dropped.' }
  ],
  resources: [
    { title: 'Timeouts, retries, and backoff with jitter', url: 'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/', type: 'article', author: 'Marc Brooker, AWS Builders Library', why: 'How to pick timeouts from latency percentiles and combine them with retries.', free: true },
    { title: 'Using load shedding to avoid overload', url: 'https://aws.amazon.com/builders-library/using-load-shedding-to-avoid-overload/', type: 'article', author: 'David Yanacek, AWS Builders Library', why: 'Practical account of shedding, goodput and cheap rejection at a large cloud provider.', free: true },
    { title: 'Site Reliability Engineering: Handling Overload', url: 'https://sre.google/sre-book/handling-overload/', type: 'book', author: 'Google SRE team', why: 'Per-client quotas, criticality, client-side throttling and graceful degradation.', free: true },
    { title: 'Site Reliability Engineering: Addressing Cascading Failures', url: 'https://sre.google/sre-book/addressing-cascading-failures/', type: 'book', author: 'Google SRE team', why: 'Load shedding, deadline propagation and queue management as defences against cascades.', free: true },
    { title: 'The Tail at Scale', url: 'https://research.google/pubs/the-tail-at-scale/', type: 'paper', author: 'Jeffrey Dean, Luiz Andre Barroso', why: 'Hedged and tied requests and why fan-out amplifies tail latency.', free: true }
  ],
  viz: ['consumer-lag-backpressure']
});
