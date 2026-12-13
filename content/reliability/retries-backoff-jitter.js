SDH.addTopic({
  id: 'retries-backoff-jitter',
  track: 'reliability',
  kind: 'concept',
  title: 'Retries, Exponential Backoff & Jitter',
  subtitle: 'Retrying turns transient errors into successes, and a careless retry policy turns a small outage into a large one.',
  level: 2,
  minutes: 32,
  importance: 3,
  tags: ['retries', 'backoff', 'jitter', 'retry-budget', 'idempotency', 'thundering-herd', 'resilience'],
  prereqs: ['failure-modes-spof', 'idempotency-exactly-once'],
  related: ['circuit-breaker-bulkhead', 'timeouts-load-shedding', 'rate-limiting-algorithms', 'delivery-semantics', 'dead-letter-backpressure', 'saga-pattern', 'observability', 'slo-sla-sli'],
  summary: "Many failures in distributed systems are transient, so retrying the call often works. But retries multiply load exactly when a dependency is weakest, and they are only safe for idempotent operations. A good policy retries only retryable errors, waits with exponential backoff and random jitter so clients do not synchronise, stops after a bounded number of attempts or a deadline, and limits retries system-wide with a budget.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: knock again, but not like that',
      blocks: [
        { t: 'p', text: "You call a friend and it rings out. You try again 10 seconds later and they pick up. In distributed systems the same thing happens constantly: a packet is dropped, a server restarts, a leader election finishes, a connection pool is momentarily exhausted. Calling again fixes a large share of these **transient** failures, which is why almost every client library, from the AWS SDKs to gRPC to HTTP clients in service meshes, ships with some form of retry." },
        { t: 'p', text: "Now picture the failure case. A database is struggling at 100 percent load and starts timing out. A thousand clients each retry immediately, then immediately again. The database now receives three to four times its normal traffic exactly when it has the least spare capacity. It cannot recover because the clients' attempts to be helpful keep it saturated. Naive retries convert a hiccup into an outage and an outage into a long one ([[failure-modes-spof]] calls this a retry storm and a route to metastable failure)." },
        { t: 'callout', kind: 'analogy', title: 'The queue at the shop door', text: "A shop is opened late by a flustered owner. If every customer who finds the door locked rattles it every second, the owner cannot get the lights on. If instead each customer walks away, waits a random few minutes that grow longer each time, and the shop only keeps a small queue, the owner gets the door open and customers trickle in. Backoff is walking away for longer each time. Jitter is not all coming back at the same minute. A retry budget is the shop limiting how many returning customers it will serve at once." },
        { t: 'h', text: 'The four questions of a retry policy' },
        { t: 'list', ordered: true, items: [
          "**Should I retry this error?** Only if it is plausibly transient and the operation is safe to repeat.",
          "**How long do I wait?** Exponential growth with randomness, capped.",
          "**When do I give up?** A maximum number of attempts and a total deadline.",
          "**How much retry traffic may the system generate?** A budget, so retries cannot exceed a fraction of real traffic."
        ] },
        { t: 'p', text: "The sections below answer each question. The interactive simulator lets you see the herd effect directly." }
      ]
    },
    {
      id: 'when-to-retry',
      title: 'Question 1: what is safe and worth retrying',
      blocks: [
        { t: 'h', text: 'Which errors' },
        { t: 'table', head: ['Error class', 'Retry?', 'Why'], rows: [
          ['Connection refused or reset, DNS blip, connect timeout', 'Yes', 'Request very likely never executed; another attempt may reach a healthy node.'],
          ['Request timeout (no response)', 'Yes, with care', 'Outcome unknown: the server may have finished the work. Only safe for idempotent operations.'],
          ['HTTP 503 Service Unavailable, 502, 504', 'Yes', 'Usually transient server or proxy conditions.'],
          ['HTTP 429 Too Many Requests', 'Yes, after the server-provided delay', 'Server is rate limiting you; honour `Retry-After` and slow down ([[rate-limiting-algorithms]]).'],
          ['HTTP 500 Internal Server Error', 'Sometimes', 'Might be a bug that will fail every time; allow a small number of attempts.'],
          ['HTTP 400, 401, 403, 404, 409, 422', 'No', 'The request itself is wrong or forbidden; repeating it gives the same answer and wastes capacity.'],
          ['Deadline exceeded for the whole operation', 'No', 'The caller no longer wants the answer; propagate the failure.'],
          ['Application "business" errors (insufficient funds)', 'No', 'Deterministic outcomes, not faults.']
        ], caption: 'Retry what is plausibly transient. Retrying a permanent error just creates load. gRPC similarly distinguishes retryable status codes such as UNAVAILABLE from others.' },
        { t: 'h', text: 'Idempotency is the licence to retry' },
        { t: 'p', text: "A timeout is ambiguous. Did the request fail before it ran, did it run and the response got lost, or is it still running? If you retry a `POST /payments` after a timeout and the first attempt actually succeeded, the customer is charged twice. A retry is only safe when repeating the operation has the same effect as doing it once: it is **idempotent**." },
        { t: 'list', ordered: false, items: [
          "By HTTP semantics, `GET`, `PUT`, `DELETE` and `HEAD` are defined as idempotent; `POST` is not. Many APIs make `PUT /orders/881` safe and make `POST /orders` unsafe unless extra work is done.",
          "For non-idempotent operations, attach an **idempotency key** (a unique id generated once per logical operation and reused on every retry). The server stores the key together with the result in the same transaction and returns the stored result on repeats. Payment APIs such as Stripe's use an `Idempotency-Key` header for exactly this reason.",
          "Make consumers idempotent in messaging systems because delivery is at-least-once ([[delivery-semantics]], [[idempotency-exactly-once]]).",
          "A retry after an ambiguous failure of a saga step must reuse the saga id and step as a key ([[saga-pattern]])."
        ] },
        { t: 'callout', kind: 'warn', title: 'Never retry a non-idempotent write blindly', text: "\"Retry three times\" on `POST /transfer` with no idempotency key will eventually move money three times. If you cannot make the call idempotent, do not retry automatically after an ambiguous failure; surface the uncertainty or reconcile by querying the outcome first." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Question 2: waiting, with exponential backoff and jitter',
      blocks: [
        { t: 'h', text: 'Exponential backoff' },
        { t: 'p', text: "Wait longer after each failure. The usual rule is delay = min(cap, base x 2^attempt). The doubling gives an overloaded server increasing breathing room; the cap keeps a patient client from waiting minutes. With base 100 ms, factor 2 and cap 10 s the schedule is:" },
        { t: 'table', head: ['Attempt (retry number)', 'Raw delay base x 2^(retry - 1)', 'Capped at 10 s', 'Cumulative wait'], rows: [
          ['1', '100 ms', '100 ms', '0.1 s'],
          ['2', '200 ms', '200 ms', '0.3 s'],
          ['3', '400 ms', '400 ms', '0.7 s'],
          ['4', '800 ms', '800 ms', '1.5 s'],
          ['5', '1,600 ms', '1.6 s', '3.1 s'],
          ['6', '3,200 ms', '3.2 s', '6.3 s'],
          ['7', '6,400 ms', '6.4 s', '12.7 s'],
          ['8', '12,800 ms', '10 s (cap)', '22.7 s']
        ], caption: 'Plain exponential backoff without randomness. Every client that failed at the same moment retries at exactly the same moments.' },
        { t: 'h', text: 'Why backoff alone is not enough: synchronised waves' },
        { t: 'p', text: "Suppose 1,000 clients all lose their connection at the instant a server restarts. With plain backoff, all 1,000 retry at t = 100 ms, all at t = 300 ms, all at t = 700 ms. The server sees spikes of 1,000 requests in a single instant, separated by silence. Capacity sized for average load is overwhelmed by each wave while sitting idle between waves. This is the **thundering herd**, and exponential backoff on its own just spaces the herd out, it does not break it up. The same synchronisation occurs with cron jobs at the top of the hour, cache expiry at one TTL ([[cache-pitfalls]]) and token refresh at one expiry." },
        { t: 'p', text: "**Jitter** adds randomness to the delay so that clients spread across the window. The AWS Architecture Blog post \"Exponential Backoff and Jitter\" (Marc Brooker) compares the main variants, and its simulations show that adding jitter dramatically reduces the number of competing calls and the completion time under contention." },
        { t: 'compare', title: 'Jitter strategies (n = 0 for the first retry, temp = min(cap, base x 2^n))', items: [
          { name: 'No jitter', pros: ['Predictable schedule, trivially testable.'], cons: ['Clients stay synchronised: repeated waves of simultaneous retries.'], useWhen: 'Almost never in a multi-client system. Acceptable for a single client talking to a private resource.' },
          { name: 'Full jitter: sleep = random(0, temp)', pros: ['Spreads clients evenly across the entire window, the best at reducing contention in the AWS simulations.', 'Simple to implement.'], cons: ['Some retries happen almost immediately (a delay near 0), which gives the server little relief for that client.', 'Cannot guarantee a minimum spacing.'], useWhen: 'The default recommendation for most services: many clients, short operations.' },
          { name: 'Equal jitter: sleep = temp/2 + random(0, temp/2)', pros: ['Guarantees at least half of the backoff, so each client really does back off.', 'Still randomises.'], cons: ['Less spread than full jitter, so somewhat more contention; the lower half of the window is never used.'], useWhen: 'When you must preserve a minimum delay, for example a downstream that asks for a floor.' },
          { name: 'Decorrelated jitter: sleep = min(cap, random(base, prev_sleep x 3))', pros: ['The next delay depends on the previous delay rather than the attempt count, which keeps clients spread out even after many rounds.', 'Performed about as well as full jitter in the AWS simulations.'], cons: ['Needs state (the previous sleep).', 'Harder to reason about and to unit test.'], useWhen: 'Long retry sequences where you want continuous decorrelation.' }
        ] },
        { t: 'calc', title: 'Spreading 1,000 clients that all failed at t = 0 (base 100 ms, no cap reached)', lines: [
          { label: 'No jitter, retry 1', expr: '1,000 clients all at t = 100 ms', result: 'one spike of 1,000 requests' },
          { label: 'Full jitter, retry 1: random(0, 100 ms)', expr: '1,000 / 100 ms', result: '~10 requests per ms, spread evenly' },
          { label: 'No jitter, retry 2', expr: 'all at t = 300 ms', result: 'spike of 1,000 again' },
          { label: 'Full jitter, retry 2: random(0, 200 ms)', expr: '1,000 / 200 ms', result: '~5 requests per ms' },
          { label: 'Full jitter, retry 3: random(0, 400 ms)', expr: '1,000 / 400 ms', result: '~2.5 requests per ms' },
          { label: 'Server capacity example', expr: '50 requests per ms', result: 'jitter fits within it, the spike of 1,000 in one ms is 20x over' }
        ], note: "With jitter the peak instantaneous load drops by one to two orders of magnitude and keeps dropping with each round, because the window widens. Averages stay the same; peaks are what break servers. Retry arrivals under full jitter are not perfectly uniform since some clients succeed in earlier rounds, but the shape is what matters." },
        { t: 'viz', id: 'retry-backoff', caption: 'Switch between no backoff, exponential backoff and each jitter strategy, and watch the load on the server over time. Increase the number of clients to see why jitter matters.' },
        { t: 'sequence', caption: 'A retry with exponential backoff and jitter against a recovering server. The idempotency key makes the second attempt safe even if the first reached the server.', actors: [{ id: 'c', label: 'Client' }, { id: 's', label: 'Service' }], steps: [
          { from: 'c', to: 's', text: 'POST /payments  (Idempotency-Key: k-42)', note: 'attempt 1, deadline 5 s' },
          { from: 's', to: 'c', text: '503 Service Unavailable', dashed: true },
          { from: 'c', to: 'c', text: 'sleep random(0, 100 ms) = 63 ms', note: 'full jitter, retry 1' },
          { from: 'c', to: 's', text: 'POST /payments  (Idempotency-Key: k-42)', note: 'attempt 2' },
          { from: 's', to: 'c', text: 'timeout, no response', dashed: true, note: 'ambiguous: did it run?' },
          { from: 'c', to: 'c', text: 'sleep random(0, 200 ms) = 151 ms', note: 'retry 2' },
          { from: 'c', to: 's', text: 'POST /payments  (Idempotency-Key: k-42)', note: 'attempt 3' },
          { from: 's', to: 'c', text: '200 OK (stored result for k-42)', dashed: true, note: 'charged exactly once' }
        ] }
      ]
    },
    {
      id: 'limits',
      title: 'Questions 3 and 4: stopping, budgets and amplification',
      blocks: [
        { t: 'h', text: 'When to give up' },
        { t: 'p', text: "Two limits, both needed. A **maximum attempt count** (typically 3 to 5 total) caps the worst case per request. A **total deadline** caps the time. The user who clicked \"Pay\" is gone after a few seconds, so there is no point retrying for 30. Pass the remaining deadline down to every retry and every nested call ([[timeouts-load-shedding]]), and use a per-attempt timeout shorter than the total so there is room for more than one attempt. For asynchronous work (queue consumers, webhooks), the budget can be minutes or hours, ending in a dead-letter queue ([[dead-letter-backpressure]], [[webhooks]])." },
        { t: 'h', text: 'Retry amplification across layers' },
        { t: 'p', text: "The most expensive mistake is retrying at every layer. If each call retries up to 2 times (3 attempts total) and a request flows through three layers to a database, the database can see 3 x 3 x 3 = 27 attempts for one user action when it is failing." },
        { t: 'diagram', dir: 'LR', caption: 'Each layer makes 3 attempts. When the database is down, every layer retries, and the attempts multiply down the stack.', nodes: [
          { id: 'u', label: 'User', kind: 'user' },
          { id: 'gw', label: 'Gateway', kind: 'gateway', sub: '3 attempts' },
          { id: 'a', label: 'Service A', kind: 'service', sub: '3 attempts' },
          { id: 'b', label: 'Service B', kind: 'service', sub: '3 attempts' },
          { id: 'db', label: 'Database (down)', kind: 'db', sub: 'sees 27 attempts' }
        ], edges: [
          { from: 'u', to: 'gw', label: '1 request' },
          { from: 'gw', to: 'a', label: 'x3' },
          { from: 'a', to: 'b', label: 'x9' },
          { from: 'b', to: 'db', label: 'x27' }
        ] },
        { t: 'table', head: ['Retry design', 'Attempts at the database per user request', 'Load on a 1,000 rps flow while failing'], rows: [
          ['No retries', '1', '1,000 rps'],
          ['Retry at the bottom layer only (3 attempts)', '3', '3,000 rps'],
          ['Every layer retries, 3 attempts, 3 retrying layers', '27', '27,000 rps'],
          ['Every layer retries, 4 attempts, 3 retrying layers', '64', '64,000 rps'],
          ['Every layer, 3 attempts, plus a 10% retry budget at each', 'about 1.33 (each layer adds up to 10%: 1.1 x 1.1 x 1.1)', 'about 1,330 rps']
        ], caption: 'Amplification is multiplicative, so one extra attempt per layer is much more costly than it looks. The gateway, the services and the client library may each have their own hidden defaults.' },
        { t: 'p', text: "Guidance from large operators: **retry at one layer**, usually the one closest to the failure that can make a sensible decision, and tell the layers above not to retry the same request (some systems return a header or status meaning \"already retried, do not retry\"). Where several layers must retry, the lower layers should give up faster. Google's SRE book recommends limiting retries per request and per client, and returning a distinct 'overloaded, do not retry' error when the backend is shedding load." },
        { t: 'h', text: 'Retry budgets' },
        { t: 'p', text: "A **retry budget** limits retries as a fraction of recent traffic, so that even if everything is failing the extra load is bounded. Typical rule: retries may be at most 10 percent of the number of successful or total requests over a sliding window. In a total outage a service with 1,000 requests per second then sends about 1,100 per second to the dependency instead of 4,000. Implementations include Envoy's retry budgets (a percentage of active requests, plus a minimum concurrency), gRPC's retry throttling (a token bucket with `maxTokens` and `tokenRatio`: each failure removes a token, each success adds a fraction, and retries are not allowed when the bucket is below half), and Finagle's retry budgets from Twitter. Resilience4j and Polly provide the retry primitive; budgets often live in the proxy or the shared client library." },
        { t: 'callout', kind: 'tip', title: 'Retries and circuit breakers work as a pair', text: "A retry says \"try again, it may work\". A [[circuit-breaker-bulkhead]] says \"stop, the dependency is unhealthy\". Wrap the retry loop in a breaker: when the breaker is open, retries fail immediately without touching the dependency. Retrying is for isolated errors; breaking is for sustained ones." }
      ]
    },
    {
      id: 'code',
      title: 'A small, correct implementation',
      blocks: [
        { t: 'p', text: "This JavaScript helper combines the points above: a retryable-error filter, full jitter, an attempt limit, an overall deadline, a per-attempt timeout, and honouring `Retry-After`. The operation receives an attempt number and an `AbortSignal` so the idempotency key can be created once outside the loop." },
        { t: 'code', lang: 'js', caption: 'Retry with full jitter and a deadline. The idempotency key is created once and reused on every attempt.', code: "const sleep = (ms) => new Promise((r) => setTimeout(r, ms));\n\nfunction isRetryable(err) {\n  if (err.name === 'AbortError') return true;           // per-attempt timeout\n  if (err.code === 'ECONNRESET' || err.code === 'ECONNREFUSED') return true;\n  return [429, 502, 503, 504].includes(err.status);\n}\n\nasync function retry(op, { maxAttempts = 4, baseMs = 100, capMs = 10000,\n                          attemptTimeoutMs = 1000, deadlineMs = 5000 } = {}) {\n  const deadline = Date.now() + deadlineMs;\n  let lastErr;\n  for (let attempt = 0; attempt < maxAttempts; attempt++) {\n    const remaining = deadline - Date.now();\n    if (remaining <= 0) break;\n    const ctrl = new AbortController();\n    const timer = setTimeout(() => ctrl.abort(), Math.min(attemptTimeoutMs, remaining));\n    try {\n      return await op(attempt, ctrl.signal);\n    } catch (err) {\n      lastErr = err;\n      if (!isRetryable(err) || attempt === maxAttempts - 1) throw err;\n      const ceiling = Math.min(capMs, baseMs * 2 ** attempt);\n      let delay = Math.random() * ceiling;                  // full jitter\n      if (err.retryAfterMs) delay = Math.max(delay, err.retryAfterMs);\n      if (Date.now() + delay >= deadline) throw err;        // no time left for another try\n      await sleep(delay);\n    } finally {\n      clearTimeout(timer);\n    }\n  }\n  throw lastErr;\n}\n\n// Usage: the key is generated ONCE per logical payment.\nconst key = crypto.randomUUID();\nawait retry((attempt, signal) =>\n  postJson('/payments', { amount: 1999 }, { headers: { 'Idempotency-Key': key }, signal }));" },
        { t: 'p', text: "Production code usually uses a library rather than a hand-rolled loop: Resilience4j `Retry` (Java), Spring Retry, Polly (.NET), `tenacity` or `backoff` (Python), the retry modes built into the AWS SDKs and `google-api-client` libraries, gRPC's built-in retry policy, or the retry policy of a proxy such as Envoy (`retry_on`, `num_retries`, `per_try_timeout`) ([[service-mesh]], [[api-gateway]]). Prefer the standard, well-configured version over custom code, and check its defaults: some libraries retry by default, which may surprise you when stacked on your own." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and where retries do not belong',
      blocks: [
        { t: 'compare', title: 'Client retry vs hedging vs fail fast', items: [
          { name: 'Retry after failure', pros: ['Simple; fixes transient errors invisibly.', 'Added load only when something goes wrong.'], cons: ['Adds latency (timeout plus backoff).', 'Amplifies load during overload.', 'Needs idempotency.'], useWhen: 'Transient faults with idempotent operations and bounded budgets.' },
          { name: 'Hedged request (send a second copy before the first fails)', pros: ['Cuts tail latency without waiting for a timeout.'], cons: ['Always adds some extra load (typically a few percent when hedging only after p95), needs idempotent reads.'], useWhen: 'Latency-sensitive reads against replicated backends ([[timeouts-load-shedding]]).' },
          { name: 'Fail fast and degrade', pros: ['Protects the dependency and the caller.', 'Predictable latency.'], cons: ['The user sees an error or reduced functionality.'], useWhen: 'Dependency is clearly unhealthy (breaker open), the operation is not idempotent, or the user can retry manually.' }
        ] },
        { t: 'h', text: 'Retries make failure more expensive in some situations' },
        { t: 'list', ordered: false, items: [
          "**Overload.** If failures are caused by saturation, retries are the worst response. Servers should signal overload explicitly (429 or 503 with Retry-After, or an application-level 'do not retry') and clients should honour it ([[timeouts-load-shedding]]).",
          "**Deterministic failures.** A malformed message or a bug that always throws will fail every time. Retrying forever blocks the queue; after N attempts move the message to a dead-letter queue ([[dead-letter-backpressure]]).",
          "**Long, expensive operations.** Retrying a 2-minute report generation may start a second copy while the first is still running. Use job ids and status polling instead.",
          "**Retrying inside a transaction.** Re-running part of a database transaction after a deadlock or serialization failure means re-running the whole transaction, with fresh reads ([[transactions-acid]]).",
          "**User-facing latency.** Three attempts with a 2 s timeout each can mean a 6 s wait. Choose attempt timeouts from the dependency's p99 and the total from the user's patience."
        ] },
        { t: 'h', text: 'Client-side vs server-side vs mesh retries' },
        { t: 'table', head: ['Where', 'Pros', 'Cons'], rows: [
          ['In application code or SDK', 'Knows idempotency, can choose per operation, can pass keys', 'Every team reimplements, inconsistent defaults'],
          ['In the proxy or service mesh (Envoy, Istio, Linkerd)', 'Uniform policy, no code change, budgets and outlier detection integrated ([[service-mesh]])', 'The proxy cannot know whether a POST is idempotent; configure by route and method with care, and avoid double retrying with the app'],
          ['In the message broker (redelivery, visibility timeout)', 'Natural for async work, durable', 'At-least-once means duplicates; consumers must be idempotent ([[message-queues]])']
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'In real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**AWS SDKs.** AWS SDKs retry throttling and transient errors by default using exponential backoff with jitter and a bounded number of attempts; some SDKs add a client-side token-bucket (retry quota) so that retries are throttled when many requests are failing. Check each SDK's documentation for its current default mode and numbers.",
          "**gRPC.** Supports a declarative retry policy (max attempts, initial and max backoff, backoff multiplier, retryable status codes) in the service config, plus retry throttling, and a transparent retry for requests that never left the client ([[grpc-protobuf]]).",
          "**Envoy.** Per-route retry policy (`retry_on`, `num_retries`, `per_try_timeout`, back-off), retry budgets and circuit-breaking limits on concurrent retries, and host selection that avoids already-tried hosts ([[service-mesh]]).",
          "**Stripe-style payment APIs.** Use idempotency keys so clients can retry safely after network failures. The pattern is widely copied across payments and booking APIs ([[idempotency-exactly-once]], [[cs-payment-system]]).",
          "**Kafka and queue consumers.** Retry topics with increasing delays and a dead-letter topic implement backoff for asynchronous processing ([[kafka-deep-dive]], [[dead-letter-backpressure]]).",
          "**Libraries.** Resilience4j (Java), Polly (.NET), Spring Retry, Failsafe (Java), tenacity (Python), cenkalti/backoff (Go), p-retry (Node)."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Retries come up the moment you draw a service calling another service, and again in payments, notification and queue designs. The signal interviewers look for is whether you reach for retries reflexively, or reason about idempotency, amplification and herds." },
        { t: 'callout', kind: 'interview', title: 'The 30-second spoken answer', text: "\"I retry only transient, idempotent failures: timeouts, 503s, connection resets, and only with an idempotency key for writes. Between attempts I use exponential backoff with full jitter, so a thousand clients that failed together do not come back together, capped at a few seconds. I limit it to three attempts inside an overall deadline, and add a retry budget of about ten percent of traffic so that when a dependency is down I am not multiplying load. And I retry at one layer only; with three layers each retrying three times the database would see 27 attempts per request. I would pair it with a circuit breaker so sustained failure stops retries altogether.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**\"Why jitter, isn't exponential backoff enough?\"** Without randomness the clients stay synchronised; exponential backoff spaces the waves but each wave is still a spike. Jitter spreads the herd.",
          "**\"Full vs equal vs decorrelated jitter?\"** Full is the default and has the least contention; equal guarantees a minimum wait; decorrelated depends on the previous sleep and keeps spreading in long sequences.",
          "**\"How do you make a payment retry safe?\"** Client generates an idempotency key once; the server stores key and result atomically with the effect ([[idempotency-exactly-once]]); a repeated key returns the stored response.",
          "**\"What if the downstream is overloaded and returns 503?\"** Honour Retry-After, back off more, and trip the breaker; do not retry harder. Server-side load shedding with a clear signal helps ([[timeouts-load-shedding]]).",
          "**\"How do you test retries?\"** Fault injection: drop and delay responses, return 503s, restart a dependency, observe request amplification in metrics ([[chaos-engineering]])."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What SDE-2 answers add', text: "Do the amplification arithmetic out loud. Name idempotency keys, deadline propagation and retry budgets. Say who should retry (one layer) and where state for budgets lives. Mention that retries must be observable: track attempts per request, retry rate and retry-induced load so you can see a storm forming ([[observability]])." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Retrying on every error.** Retrying a 400 or 403 never helps and just adds load.",
          "**Fixed delays or no jitter.** Predictable schedules synchronise clients into waves.",
          "**Unlimited retries.** Without a maximum attempts and deadline, a blocked dependency accumulates infinite work. Bound both.",
          "**Retrying at several layers.** Multiplies attempts (27x or 64x). Pick one layer and propagate a 'do not retry' signal.",
          "**Generating a new idempotency key on each retry.** That defeats the purpose and charges the customer twice. Generate once per logical operation.",
          "**Counting retries as successes in your SLI.** The user waited and a dependency was hammered even though the final result was a 200 ([[slo-sla-sli]]). Track attempts and latency, not only outcomes.",
          "**Ignoring Retry-After and 429.** Retrying through rate limiting escalates to blocks and bans.",
          "**Per-attempt timeout longer than the total deadline.** The first attempt eats the whole budget and there is no second try.",
          "**Retry storms on startup or reconnect.** When a service or cache restarts, every client reconnects at once. Add jitter on reconnect, warm-up, and connection limits.",
          "**Not testing the failure path.** Retry code is rarely executed in normal operation, so bugs hide until an incident."
        ] }
      ]
    }
  ],
  takeaways: [
    "Retry only transient errors (timeouts, connection resets, 502/503/504, 429 after Retry-After) and never 4xx client errors or deterministic failures.",
    "A timeout is ambiguous, so retries need idempotency: a client-generated idempotency key, created once per logical operation and stored with the result by the server.",
    "Exponential backoff (for example base 100 ms, doubling, capped at 10 s) spaces retries; jitter breaks synchronisation. Full jitter, sleep = random(0, min(cap, base x 2^n)), is the default; equal jitter keeps a minimum wait; decorrelated jitter depends on the previous sleep.",
    "Retries multiply across layers: three layers with three attempts each means 27 attempts at the bottom, four attempts each means 64. Retry at one layer and propagate a do-not-retry signal.",
    "Bound retries with a maximum attempt count, an overall deadline and a retry budget (for example at most 10 percent of requests), so a total outage adds at most about 10 percent load instead of 300 percent.",
    "Pair retries with circuit breakers and load shedding: retries handle isolated blips, breakers handle sustained failure, and servers should tell clients explicitly when not to retry."
  ],
  interviewQuestions: [
    { q: 'Design the retry policy for a service that calls a payment provider.', level: 'SDE-2', hint: 'Idempotency, backoff, bounds, where to retry.', answer: [
      'Generate an idempotency key once per payment and send it on every attempt; the provider stores key and result and returns the stored result on repeats.',
      'Retry only connect errors, timeouts, 429 (after Retry-After) and 502/503/504; never 4xx business errors such as declined cards.',
      'Exponential backoff with full jitter (100 ms base, 2x, cap a few seconds), at most 3 to 4 attempts inside a 5 to 10 s deadline, per-attempt timeout from the provider p99.',
      'Retry at one layer only, add a retry budget and a circuit breaker; if the outcome stays unknown, query payment status by key or reconcile later instead of charging again.'
    ] },
    { q: 'Explain why jitter is needed with exponential backoff. What happens without it?', level: 'SDE-2', hint: 'Synchronised clients, peaks versus averages.', answer: [
      'Without jitter, clients that failed at the same moment retry at identical times (100, 300, 700 ms), so the server sees spike after spike separated by idle gaps; backoff spaces the waves, it does not remove them.',
      'Jitter randomises delay so retries spread across the window; peak load falls by one to two orders of magnitude and the server can recover.',
      'Full jitter: random(0, temp); equal jitter: half fixed plus half random; decorrelated: random(base, prev x 3).',
      'The AWS Architecture Blog simulations show jittered variants complete with far fewer competing calls.'
    ] },
    { q: 'Three services in a chain each retry 3 times (4 attempts) when calling the next. The database slows down. What happens and how do you fix it?', level: 'SDE-2', hint: 'Do the multiplication.', answer: [
      'Attempts multiply: 4 x 4 x 4 = 64 database calls per user request, producing a retry storm that keeps the database saturated and can turn a slowdown into a long outage.',
      'Fix: retry at only one layer, use shorter timeouts and fewer attempts at deeper layers, propagate deadlines so no layer works past the caller deadline, and add retry budgets (about 10 percent).',
      'Add circuit breakers so sustained failures stop retries, and have the overloaded service return an explicit do-not-retry signal.',
      'Monitor attempts per request and retry ratio so the amplification is visible.'
    ] },
    { q: 'How do retries interact with timeouts and circuit breakers?', level: 'SDE-2', hint: 'Order of the wrappers and the arithmetic.', answer: [
      'Each attempt needs its own timeout; the sum of attempts plus backoff must fit inside the overall deadline, otherwise the first timeout consumes everything.',
      'The breaker wraps the retry loop (or each attempt): when open, calls fail immediately and the retry loop stops, preventing retries from hammering an unhealthy dependency.',
      'Retries address isolated transient errors; breakers address sustained failure; both should be reflected in metrics.',
      'Order commonly used: deadline outermost, then retry, then circuit breaker, then per-attempt timeout around the call.'
    ] }
  ],
  quiz: [
    { q: 'A client calls POST /orders and the request times out. The client has no idempotency key. What is the safest choice?', options: ['Retry up to 3 times with backoff; timeouts are always transient', 'Do not retry automatically; check the outcome or add an idempotency key before retrying, because the first attempt may have succeeded', 'Retry immediately once, because one duplicate is harmless', 'Switch the call to GET so it can be retried'], answer: 1, explain: 'After a timeout the outcome is unknown. Blind retries of a non-idempotent write can create duplicate orders. The fix is an idempotency key or a status check. "One duplicate is harmless" is untrue for orders and payments, and changing the verb does not change the semantics.' },
    { q: '2,000 clients lose a connection simultaneously and use exponential backoff (100 ms base, doubling) with no jitter. Which describes the traffic the server sees?', options: ['A smooth stream spread across time', 'Waves of about 2,000 simultaneous requests at 100 ms, 300 ms, 700 ms and so on, with idle gaps between', 'Constant 2,000 requests per second', 'No load because backoff reduces retries to zero'], answer: 1, explain: 'Identical schedules keep the clients synchronised, so each retry round arrives as a spike. Backoff changes the spacing of waves, not their synchronisation. Jitter is what spreads the clients across the window.' },
    { q: 'Which jitter formula is "full jitter" for retry n with temp = min(cap, base x 2^n)?', options: ['sleep = temp', 'sleep = temp / 2 + random(0, temp / 2)', 'sleep = random(0, temp)', 'sleep = min(cap, random(base, prev_sleep x 3))'], answer: 2, explain: 'Full jitter draws uniformly from zero to the exponential ceiling. The first option has no jitter, the second is equal jitter, and the last is decorrelated jitter. The AWS analysis found full and decorrelated jitter reduce contention best.' },
    { q: 'A request passes through gateway, service A and service B. Each retries failed calls with 3 total attempts. B\'s database goes down. How many attempts reach the database for one user request?', options: ['3', '9', '27', '81'], answer: 2, explain: 'The gateway makes 3 attempts to A; each makes 3 to B; each of those makes 3 to the database: 3 x 3 x 3 = 27. Counting only one layer (3) or two (9) misses the multiplication through the stack. 81 would require a fourth retrying layer.' },
    { q: 'With a 10% retry budget, a service sends 1,000 rps to a dependency that has gone completely down. Roughly how much traffic does the dependency receive?', options: ['About 1,100 rps: the original requests plus retries capped at about 10 percent', 'About 4,000 rps regardless', 'Zero, because the budget blocks all traffic', 'About 10,000 rps'], answer: 0, explain: 'The budget caps retries to roughly a tenth of regular traffic, so the amplification is bounded to about 1.1x instead of 3-4x or more. It does not block original requests. Without a budget a 3-retry policy would multiply the load by up to four.' },
    { q: 'A consumer repeatedly fails to process one malformed message and retries it with backoff forever. What is the most likely consequence and best remedy?', options: ['The retry will eventually succeed, so no remedy is needed', 'The queue is blocked behind a poison message; cap attempts and move it to a dead-letter queue for inspection', 'Increase the retry delay to 1 hour', 'Delete the message immediately without logging'], answer: 1, explain: 'A deterministic failure never succeeds on retry; backoff only slows the damage while blocking or wasting capacity. Bounded attempts and a dead-letter queue preserve the message for diagnosis while freeing the pipeline. Deleting silently loses data.' }
  ],
  flashcards: [
    { front: 'Which errors should you retry?', back: 'Transient ones: connection resets, connect and request timeouts, 502/503/504, and 429 after the Retry-After delay. Not 4xx client errors, business errors or deterministic failures.' },
    { front: 'Why do retries need idempotency?', back: 'A timeout leaves the outcome unknown; the first attempt may have succeeded. Repeating a non-idempotent write duplicates it. Use a client-generated idempotency key stored with the result.' },
    { front: 'Exponential backoff schedule (base 100 ms, x2, cap 10 s)', back: '100, 200, 400, 800, 1,600, 3,200, 6,400 ms, then 10,000 ms (cap). Cumulative after 7 retries is about 12.7 s.' },
    { front: 'Full jitter formula', back: 'sleep = random(0, min(cap, base x 2^n)). Spreads clients across the whole window; the default recommendation (AWS Architecture Blog).' },
    { front: 'Equal jitter and decorrelated jitter', back: 'Equal: temp/2 + random(0, temp/2), keeps a minimum wait. Decorrelated: min(cap, random(base, prev_sleep x 3)), depends on the previous delay rather than the attempt number.' },
    { front: 'Thundering herd', back: 'Many clients acting at the same instant (retrying, reconnecting, refreshing an expired cache). Mitigate with jitter, staggered expiry, request coalescing and connection limits.' },
    { front: 'Retry amplification', back: 'Retries multiply across layers: 3 layers x 3 attempts = 27 calls at the bottom (64 with 4 attempts). Retry at one layer, propagate a do-not-retry signal, use budgets.' },
    { front: 'Retry budget', back: 'A cap on retries as a fraction of recent traffic (for example 10 percent). In a total outage it bounds load to about 1.1x instead of 4x. Implemented by Envoy, gRPC retry throttling and client libraries.' },
    { front: 'Retries and circuit breakers', back: 'Retries fix isolated blips; a breaker stops all calls when failure is sustained. Wrap the retry in a breaker so an open breaker fails fast and stops the retries.' },
    { front: 'Why bound with both attempts and a deadline?', back: 'Attempts cap per-request work; the deadline caps latency and reflects when the caller stops caring. Per-attempt timeout times attempts plus backoff must fit inside the deadline.' }
  ],
  resources: [
    { title: 'Exponential Backoff and Jitter', url: 'https://aws.amazon.com/blogs/architecture/exponential-backoff-and-jitter/', type: 'article', author: 'Marc Brooker, AWS Architecture Blog', why: 'The reference comparison of no jitter, full, equal and decorrelated jitter with simulation results.', free: true },
    { title: 'Timeouts, retries, and backoff with jitter', url: 'https://aws.amazon.com/builders-library/timeouts-retries-and-backoff-with-jitter/', type: 'article', author: 'Marc Brooker, AWS Builders Library', why: 'Practical guidance on picking timeouts, limiting retries and avoiding amplification.', free: true },
    { title: 'Site Reliability Engineering: Handling Overload', url: 'https://sre.google/sre-book/handling-overload/', type: 'book', author: 'Google SRE team', why: 'Per-request and per-client retry limits, and why retries amplify overload.', free: true },
    { title: 'Azure Architecture Center: Retry pattern', url: 'https://learn.microsoft.com/en-us/azure/architecture/patterns/retry', type: 'docs', author: 'Microsoft', why: 'A concise vendor-neutral description of transient faults, retry strategies and idempotency considerations.', free: true },
    { title: 'Envoy: router filter retry policy', url: 'https://www.envoyproxy.io/docs/envoy/latest/configuration/http/http_filters/router_filter', type: 'docs', author: 'Envoy project', why: 'See how a production proxy exposes retry_on, num_retries, per-try timeout and budgets.', free: true }
  ],
  viz: ['retry-backoff']
});
