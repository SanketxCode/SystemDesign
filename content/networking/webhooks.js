SDH.addTopic({
  id: 'webhooks',
  track: 'networking',
  kind: 'concept',
  title: 'Webhooks & Callbacks',
  subtitle: 'Reverse APIs: the server calls you when something happens. Simple to start, full of distributed-systems traps when it matters.',
  level: 1,
  minutes: 30,
  importance: 1,
  tags: ['webhooks', 'hmac', 'retries', 'idempotency', 'callbacks', 'event-delivery', 'polling', 'security'],
  prereqs: ['rest-api-design'],
  related: ['api-design-best-practices', 'idempotency-exactly-once', 'retries-backoff-jitter', 'message-queues', 'delivery-semantics', 'dead-letter-backpressure', 'realtime-comms', 'outbox-pattern', 'security-fundamentals'],
  summary: "A webhook is an HTTP callback: when an event occurs, the provider POSTs a signed JSON payload to a URL you registered. This topic covers why webhooks beat polling, how HMAC signatures prove authenticity, how providers retry, why ordering and duplicates are your problem, and how to build both a reliable sender and an idempotent receiver.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: leave your number instead of calling every hour',
      blocks: [
        { t: 'p', text: "You order a custom sofa. You can phone the shop every morning asking \"is it ready?\" (polling), or you can leave your number and ask them to call when it is. The second is cheaper for both sides and you hear the news sooner. A **webhook** is that phone call: instead of the client repeatedly asking an API for changes, the **provider sends an HTTP request to a URL the client registered** at the moment the event happens." },
        { t: 'p', text: "Consider a payment. Your shop creates a payment with a provider such as Stripe, and the customer completes a 3-D Secure challenge in another tab, or a bank transfer settles hours later. Your server is not part of that flow and cannot know when it finishes. Without webhooks you poll `GET /payments/pay_123` every few seconds for every pending payment, wasting requests and still reacting late. With a webhook, the provider POSTs `payment.succeeded` to `https://shop.example/hooks/payments` the instant it happens, and you ship the order." },
        { t: 'callout', kind: 'analogy', title: 'Webhooks are reverse APIs', text: "In a normal API you are the client and the provider is the server. In a webhook the roles flip for that one request: the provider is the HTTP **client** and your endpoint is the HTTP **server**. That means you must expose a public, reachable, secured endpoint, and it means the provider must treat your server as an untrusted, flaky, slow third party. Both sides have homework." },
        { t: 'p', text: "Webhooks are the integration style of the internet's SaaS layer: payment events, repository pushes, chat commands, shipping updates, form submissions. They are also a small, concrete instance of a very general pattern, **at-least-once event delivery over an unreliable network**, so everything you learn here transfers to message queues and event-driven systems ([[delivery-semantics]], [[event-driven-architecture]])." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works',
      blocks: [
        { t: 'steps', title: 'The lifecycle', items: [
          { title: 'Register', text: 'You give the provider a URL (https only), choose the event types you care about (`payment.succeeded`, `charge.refunded`) and receive a **signing secret**.' },
          { title: 'Event happens', text: 'Something changes inside the provider. It writes an event record with a unique id (and usually enqueues it for delivery).' },
          { title: 'Deliver', text: 'A delivery worker POSTs the event JSON to your URL with headers including a signature and timestamp, and waits for your response with a short timeout (often 5 to 30 seconds).' },
          { title: 'Verify and acknowledge', text: 'You check the signature on the raw body, reject stale timestamps, store or enqueue the event, and return `2xx` quickly.' },
          { title: 'Retry on failure', text: 'Anything other than a timely 2xx (including timeouts and 5xx) makes the provider retry later with backoff, so your handler will see **duplicates**.' },
          { title: 'Process asynchronously', text: 'A worker on your side handles the event idempotently, updates your database and triggers follow-ups.' }
        ] },
        { t: 'sequence', caption: 'A webhook delivery with a failed first attempt. The receiver acknowledges fast, queues the work, and de-duplicates by event id.',
          actors: [{ id: 'p', label: 'Provider (sender)' }, { id: 'r', label: 'Your endpoint' }, { id: 'q', label: 'Queue' }, { id: 'w', label: 'Worker + DB' }],
          steps: [
            { from: 'p', to: 'r', text: 'POST /hooks/payments  payment.succeeded (evt_9f2)', note: 'Headers: signature + timestamp. Attempt 1' },
            { from: 'r', to: 'q', text: 'Verify HMAC + timestamp, then try to enqueue evt_9f2 (publish fails)' },
            { from: 'r', to: 'p', text: '503 (queue briefly unavailable)', note: 'Provider schedules a retry with backoff' },
            { from: 'p', to: 'r', text: 'POST same event evt_9f2 again (attempt 2, after ~1 minute)' },
            { from: 'r', to: 'q', text: 'Enqueue evt_9f2' },
            { from: 'r', to: 'p', text: '200 OK (within 1-2 s)' },
            { from: 'q', to: 'w', text: 'Deliver evt_9f2' },
            { from: 'w', to: 'q', text: 'ACK after: INSERT processed_events(evt_9f2) ON CONFLICT DO NOTHING; if new, mark order paid', note: 'Dedupe makes duplicate deliveries harmless' }
          ] },
        { t: 'h', text: 'What a delivery looks like' },
        { t: 'code', lang: 'text', caption: 'A webhook request as the receiver sees it (Stripe-style signature header)', code: `POST /hooks/payments HTTP/1.1
Host: shop.example
Content-Type: application/json
User-Agent: Stripe/1.0 (+https://stripe.com/docs/webhooks)
Stripe-Signature: t=1736851200,v1=5257a869e7ecebeda32affa62cdca3fa51cad7e77a0e56ff536d0ce8e108d8bd

{
  "id": "evt_1QX9aB2eZvKYlo2C",
  "object": "event",
  "type": "payment_intent.succeeded",
  "created": 1736851199,
  "api_version": "2024-06-20",
  "data": { "object": { "id": "pi_3QX9a...", "amount": 4598, "currency": "inr", "status": "succeeded", "metadata": { "order_id": "ord_7731" } } }
}

HTTP/1.1 200 OK` },
        { t: 'p', text: "Notice the design choices: a **stable event id** (the dedupe key), a **type** to route on, a **timestamp** (for replay protection and staleness checks), and the **object snapshot** in the payload. Providers choose between *fat events* (full object, as above, fast for receivers but possibly stale by the time you read it) and *thin events* (just ids, forcing you to call the API for the current state, slower but always fresh and keeps sensitive data off the wire). Many providers send fat events and recommend fetching the object when correctness depends on the latest state." }
      ]
    },
    {
      id: 'signing',
      title: 'Signing: how you know a webhook is real',
      blocks: [
        { t: 'p', text: "Your webhook URL is a public endpoint. Anyone who discovers it can POST a forged `payment.succeeded` for an unpaid order and get free goods. IP allow-lists help but are brittle (providers change ranges, and shared egress can be spoofed behind proxies). The standard defence is a **signature**: the provider and you share a secret, the provider computes a **keyed hash (HMAC)** of the message, and you recompute and compare it. Only someone holding the secret can produce a valid signature, and any change to the body invalidates it." },
        { t: 'list', ordered: false, items: [
          "**HMAC-SHA256** (RFC 2104): `signature = HMAC(secret, message)` using SHA-256. It is fast, standard and available in every language.",
          "**Sign the raw bytes.** Re-serialising parsed JSON changes whitespace and key order and breaks verification. Frameworks that auto-parse the body before your handler runs are the number one cause of 'signature mismatch' bugs. Capture the raw body.",
          "**Include a timestamp in the signed message** (Stripe signs `timestamp + \".\" + body`). Without it, an attacker who captured one valid request can **replay** it forever. The receiver rejects timestamps older than a tolerance (commonly 5 minutes).",
          "**Compare in constant time** (`crypto.timingSafeEqual`, `hmac.compare_digest`). A normal string compare returns early at the first mismatch and leaks information through timing.",
          "**Support secret rotation:** providers can send several signatures (for example `v1=` for each active secret), and you accept any valid one during the overlap.",
          "**Per-endpoint secrets** limit the blast radius; store them like passwords (secret manager, never in the repo)."
        ] },
        { t: 'code', lang: 'js', caption: 'Receiver: verify a Stripe-style signature in Node.js (Express)', code: `const crypto = require('crypto');
const express = require('express');
const app = express();

// IMPORTANT: capture the raw body for this route, do NOT use express.json() here
app.post('/hooks/payments', express.raw({ type: 'application/json' }), async (req, res) => {
  const header = req.get('Stripe-Signature') || '';
  const pairs = header.split(',').map(kv => kv.split('='));
  const timestamp = pairs.find(([k]) => k === 't')?.[1];
  const received = pairs.filter(([k]) => k === 'v1').map(([, v]) => v);  // several during secret rotation
  if (!timestamp || received.length === 0) return res.status(400).end();

  // 1. Replay protection: reject old timestamps
  const ageSeconds = Math.abs(Date.now() / 1000 - Number(timestamp));
  if (ageSeconds > 300) return res.status(400).send('timestamp outside tolerance');

  // 2. Recompute the signature over "timestamp.rawBody"
  const signedPayload = timestamp + '.' + req.body.toString('utf8');
  const expected = crypto.createHmac('sha256', process.env.WEBHOOK_SECRET)
                         .update(signedPayload).digest('hex');

  // 3. Constant-time comparison (lengths must match first)
  const a = Buffer.from(expected);
  const valid = received.some(sig => {
    const b = Buffer.from(sig || '');
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  });
  if (!valid) return res.status(400).send('bad signature');

  // 4. Acknowledge quickly; do the real work asynchronously
  const event = JSON.parse(req.body.toString('utf8'));
  await queue.publish('payment-events', { id: event.id, type: event.type, payload: event });
  res.status(200).end();
});` },
        { t: 'callout', kind: 'tip', title: 'The Standard Webhooks convention', text: "Many providers invented their own header names and formats. The Standard Webhooks specification proposes uniform headers (`webhook-id`, `webhook-timestamp`, `webhook-signature`) and HMAC or asymmetric (Ed25519) signing, so one library verifies webhooks from many senders. If you build a sender, follow an existing convention rather than inventing a new scheme." },
        { t: 'p', text: "Signing authenticates and protects integrity; it does not hide the content. Always use **HTTPS** so payloads are encrypted in transit. Some senders also offer mutual TLS or asymmetric signatures (the receiver verifies with a public key and cannot forge events, which matters when the receiver is less trusted than the sender), and some let you pass a custom header or token you configured. See [[https-tls]] and [[security-fundamentals]]." }
      ]
    },
    {
      id: 'reliability',
      title: 'Retries, ordering and idempotent receivers',
      blocks: [
        { t: 'h', text: 'Retries: the sender side' },
        { t: 'p', text: "The receiver is someone else's server: it deploys, crashes, times out and rate limits you. A webhook sender must therefore retry. The standard policy is **exponential backoff with jitter** over hours to days, then give up and surface the failure. Stripe, for example, retries failed deliveries in live mode with exponential backoff for up to three days. GitHub does not automatically redeliver but lets you redeliver from its UI and API. Whatever the policy, document it." },
        { t: 'table', head: ['Receiver response', 'Sender should', 'Why'], rows: [
          ['2xx within timeout', 'Mark delivered', 'Success'],
          ['Timeout / connection error', 'Retry with backoff', 'The receiver may or may not have processed it: the classic ambiguity, so receivers must be idempotent'],
          ['5xx', 'Retry with backoff', 'Transient receiver failure'],
          ['429', 'Retry, honour Retry-After', 'Receiver asks for slower delivery'],
          ['3xx', 'Usually treat as failure (do not follow redirects blindly)', 'Redirects can bounce to internal addresses (SSRF risk)'],
          ['4xx (400, 401, 404, 410)', 'Retry a few times or give up; 410 should disable the endpoint', 'Likely a permanent misconfiguration'],
          ['Repeated failure for days', 'Disable the endpoint, email the owner, keep events for replay', 'Protect your own delivery capacity ([[dead-letter-backpressure]])']
        ] },
        { t: 'code', lang: 'text', caption: 'An illustrative retry schedule (jitter added to every delay)', code: `attempt 1: immediately
attempt 2: +1 min
attempt 3: +5 min
attempt 4: +30 min
attempt 5: +2 h
attempt 6: +6 h
attempt 7+: +12 h ... until ~3 days, then mark failed and disable the endpoint
Timeout per attempt: 10 s. Pause deliveries to an endpoint after N consecutive failures (circuit breaker), probing occasionally.` },
        { t: 'h', text: 'Duplicates: assume at-least-once' },
        { t: 'p', text: "Because the sender retries on any ambiguity, the same event **will** arrive more than once: your 200 was lost, you responded after the timeout, or the sender crashed between your response and recording success. Exactly-once delivery over HTTP does not exist; what you build is **at-least-once delivery plus an idempotent receiver**, giving exactly-once *effects* ([[idempotency-exactly-once]])." },
        { t: 'code', lang: 'sql', caption: 'Receiver-side dedupe: the unique constraint is the guard', code: `CREATE TABLE processed_events (
  event_id     text PRIMARY KEY,
  received_at  timestamptz NOT NULL DEFAULT now()
);

-- In the same transaction as the business update:
BEGIN;
INSERT INTO processed_events (event_id) VALUES ('evt_1QX9aB2eZvKYlo2C')
  ON CONFLICT (event_id) DO NOTHING;
-- if 0 rows were inserted: duplicate, COMMIT and return 200 without doing the work again
UPDATE orders SET status = 'paid' WHERE id = 'ord_7731' AND status = 'pending_payment';
COMMIT;
-- The conditional UPDATE is a second layer: even without the table, repeating it changes nothing.` },
        { t: 'h', text: 'Ordering: do not rely on it' },
        { t: 'p', text: "Events are generated in order but delivered by many parallel workers with independent retries. `payment.failed` followed by `payment.succeeded` (a retry by the customer) can arrive as succeeded then failed if the first attempt of the failure event was delayed by a retry. If you apply events blindly in arrival order, you mark a paid order as failed." },
        { t: 'list', ordered: false, items: [
          "**Use the object's state, not the event order.** Prefer handlers that, on any payment event, **fetch the current object** from the API and reconcile to it (a 'fetch-latest' approach). This makes ordering and duplicates irrelevant.",
          "**Compare versions.** If events carry a monotonic sequence, version or `created` timestamp for the same object, ignore any event older than what you have stored.",
          "**Model state machines with allowed transitions.** An event that would move an order backwards (`paid` to `pending`) is ignored or flagged.",
          "**Sender-side ordering** is possible but costly: serialise deliveries per endpoint or per object key (like a partitioned log), which means one stuck event blocks everything behind it (head-of-line blocking, see [[tcp-udp]]). Most providers choose parallel delivery and document 'no ordering guarantee'.",
          "**Reconciliation job:** periodically list recent objects from the provider's API and fix drift. It is the safety net for events that never arrived. Webhooks are the fast path, polling is the correctness backstop."
        ] },
        { t: 'h', text: 'Respond fast, process later' },
        { t: 'p', text: "Senders time out in seconds. If your handler verifies, writes the raw event to a durable queue or table, and returns 200 in milliseconds, you are resilient: your slow downstream systems cannot cause timeouts, which would cause retries, which would add more load (a retry storm). Do the real work from the queue, with its own retries and a dead-letter queue ([[message-queues]], [[dead-letter-backpressure]]). Also keep the raw payload for debugging and replay." }
      ]
    },
    {
      id: 'vs-polling',
      title: 'Webhooks vs polling vs streaming',
      blocks: [
        { t: 'compare', title: 'Ways to learn about changes in another system', items: [
          { name: 'Webhooks (push over HTTP)', pros: ['Near real time with no wasted requests', 'Easy to adopt: just an HTTPS endpoint', 'Provider-scale friendly: one event, N subscribers'], cons: ['You must expose a public, secured, highly available endpoint', 'Delivery is at-least-once, unordered, and can be missed entirely', 'Harder to test locally (tunnels such as ngrok or the provider CLI) and to debug', 'Receiver outages create backlogs and retries'], useWhen: 'Event-driven integrations with SaaS providers and partners where changes are infrequent and latency of seconds matters.' },
          { name: 'Polling (pull)', pros: ['No inbound endpoint; works behind firewalls and on laptops', 'You control the pace and can use cursors or ETags to be efficient', 'Simple, easy to reason about and replay'], cons: ['Wasteful when changes are rare (most requests return nothing)', 'Latency equals the polling interval', 'Rate limits and cost scale with number of entities'], useWhen: 'Few entities, tolerable latency, closed networks, or as the reconciliation safety net behind webhooks.' },
          { name: 'Streaming / queues (Kafka, SSE, WebSocket, cloud event buses)', pros: ['Durable, ordered per partition, replayable from an offset', 'High throughput, consumer controls its pace'], cons: ['Heavier infrastructure and credentials for consumers', 'Not universally available across organisations'], useWhen: 'Internal systems or large partners with high event volume. See [[kafka-deep-dive]], [[realtime-comms]], [[pub-sub]].' }
        ] },
        { t: 'p', text: "A robust integration usually combines them: **webhooks for speed, polling for completeness**. The webhook tells you quickly that something changed; a periodic job lists changes since your last checkpoint to repair anything you missed. Some providers now offer an **event list API** (`GET /events?created[gt]=...`) precisely for this reconciliation, and managed event buses (AWS EventBridge, Azure Event Grid, Google Eventarc) bridge the gap between webhooks and queues, buffering deliveries and retrying." }
      ]
    },
    {
      id: 'sender-design',
      title: 'Building the sender: a webhook delivery system',
      blocks: [
        { t: 'p', text: "If you offer webhooks to your own customers, you are building a mini message-delivery platform. The core is the same as any reliable event pipeline: record the event durably in the same transaction as the state change (the [[outbox-pattern]]), then deliver asynchronously with retries." },
        { t: 'diagram', caption: 'A webhook delivery pipeline. The outbox guarantees events are never lost; workers deliver with per-endpoint isolation so one slow customer cannot starve others.', dir: 'LR',
          nodes: [
            { id: 'svc', label: 'Core service', kind: 'service', sub: 'state change + event row, one txn' },
            { id: 'ob', label: 'Events table (outbox)', kind: 'db' },
            { id: 'q', label: 'Delivery queue', kind: 'queue', sub: 'partitioned by endpoint' },
            { id: 'w', label: 'Delivery workers', kind: 'worker', sub: 'sign, POST, timeout 10 s' },
            { id: 'ep', label: 'Customer endpoint', kind: 'external' },
            { id: 'rt', label: 'Retry scheduler', kind: 'cron', sub: 'backoff + jitter' },
            { id: 'dlq', label: 'Dead letters / replay', kind: 'storage' },
            { id: 'ui', label: 'Dashboard + API', kind: 'client', sub: 'attempts, redeliver' }
          ],
          edges: [
            { from: 'svc', to: 'ob', label: 'insert' }, { from: 'ob', to: 'q', label: 'relay (CDC / poller)' }, { from: 'q', to: 'w' },
            { from: 'w', to: 'ep', label: 'POST + signature' }, { from: 'w', to: 'rt', label: 'on failure', dashed: true }, { from: 'rt', to: 'q', label: 're-enqueue', dashed: true },
            { from: 'w', to: 'dlq', label: 'give up', dashed: true }, { from: 'ui', to: 'dlq', label: 'redeliver' }
          ] },
        { t: 'list', ordered: false, items: [
          "**Per-endpoint isolation.** Give each customer endpoint its own concurrency limit and queue partition, and a **circuit breaker** that pauses deliveries after consecutive failures. Otherwise one customer whose server hangs for 10 seconds per request consumes all your workers ([[circuit-breaker-bulkhead]]).",
          "**Rate limit your outbound deliveries** to each endpoint (customers can be overwhelmed by a burst), and allow them to configure it.",
          "**SSRF defence.** The URL is attacker-chosen. Block private, loopback and link-local ranges (including `169.254.169.254`, the cloud metadata service), resolve DNS yourself and connect to the checked IP to prevent DNS rebinding, refuse redirects, require HTTPS, and send from a dedicated egress network so you can allow-list the source IPs for customers ([[proxies]]).",
          "**Observability for customers:** a dashboard of attempts with status codes, response bodies (truncated), latency and a **manual redeliver** button; most 'webhook problems' are the customer's endpoint being down or misconfigured, and they must be able to see that themselves ([[observability]]).",
          "**Endpoint verification and secrets:** optionally verify ownership at registration (a challenge request), generate a strong per-endpoint secret, support rotation with overlap.",
          "**Event catalogue and versioning:** version payload schemas, add fields compatibly, never remove them in place ([[api-design-best-practices]]); include `api_version` in the payload.",
          "**Retention and replay:** keep events for weeks so customers can replay after an outage, and expose an events API for reconciliation.",
          "**Payload size limits** and gzip; send identifiers plus a link for huge objects."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and failure modes',
      blocks: [
        { t: 'table', head: ['Failure', 'Effect', 'Mitigation'], rows: [
          ['Receiver down for hours', 'Backlog of retries; events delayed or, after the retry window, lost', 'Provider keeps events and supports replay; receiver runs a reconciliation poll after recovery'],
          ['Duplicate delivery', 'Double side effects (two shipments, two emails)', 'Idempotent handler keyed by event id plus state-based updates'],
          ['Out-of-order delivery', 'Newer state overwritten by older event', 'Fetch-latest, version comparison, state machine transitions'],
          ['Forged request', 'Attacker triggers business actions', 'HMAC verification over raw body, timestamp tolerance, HTTPS, secret rotation'],
          ['Replay of a captured request', 'Old event re-applied', 'Timestamp in the signature plus event-id dedupe'],
          ['Slow receiver', 'Timeouts, retries, then load amplification on both sides', 'ACK fast, process async; sender uses timeouts, concurrency caps and circuit breakers'],
          ['Thundering herd after an outage', 'All queued retries hit the recovering receiver at once', 'Jittered backoff, rate-limited redelivery, receiver autoscaling or throttling with 429 and Retry-After'],
          ['Schema change', 'Parsers break on unknown fields or removed fields', 'Tolerant readers; versioned events; additive changes only'],
          ['Sensitive data in payloads', 'PII in logs and in transit', 'Thin events with fetch-by-id, redact logs, least-privilege tokens']
        ] },
        { t: 'callout', kind: 'warn', title: 'Never trust the payload for authorisation-critical facts', text: "Even with a valid signature, treat the event as a notification. For high-stakes actions (releasing goods, crediting a wallet), confirm the fact with a direct authenticated API call to the provider, or at least check amount, currency and your own order id against your records. A signed event for a different order or amount is still a bug you should not act on blindly ([[cs-payment-system]])." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world usage',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Stripe** sends events such as `payment_intent.succeeded` and `invoice.paid`, signs them with a `Stripe-Signature` header (timestamp plus HMAC-SHA256, default 5-minute tolerance), retries failed deliveries with exponential backoff for up to three days in live mode, and offers an events API and a CLI to forward events to localhost for development.",
          "**GitHub** webhooks send repository events (push, pull request, issue) with an `X-Hub-Signature-256: sha256=...` HMAC header and an `X-GitHub-Delivery` id; delivery has a short timeout and the UI/API lets you view and redeliver attempts.",
          "**Shopify, Twilio, Slack and PayPal** use webhooks or HTTP callbacks for order events, SMS status callbacks, slash commands and Events API, each with their own signing schemes.",
          "**CI/CD systems**: a push webhook from your Git host triggers a build; Jenkins, GitHub Actions and many deploy tools start this way.",
          "**Cloud buses**: AWS EventBridge API destinations, SNS HTTP subscriptions and Azure Event Grid deliver events to HTTP endpoints with retries and dead-letter options, so you can use managed infrastructure instead of building the sender.",
          "**Payments and fintech flows** in this hub (for example [[cs-payment-system]] and [[cs-digital-wallet]]) rely on webhooks for asynchronous settlement notifications, which is why reconciliation jobs always accompany them."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: how do you design webhook delivery?', text: "\"I write the event to an outbox table in the same transaction as the state change, a relay publishes it to a queue partitioned by endpoint, and workers POST it with a timeout, an HMAC signature over timestamp plus raw body and the event id. Failures retry with exponential backoff and jitter for up to a few days, then the endpoint is disabled and events go to a dead-letter store for replay. Delivery is at-least-once and unordered, so I document that receivers must dedupe by event id and reconcile state. I add per-endpoint concurrency limits and circuit breakers so one slow customer cannot starve others, SSRF protections on the URL, and a dashboard with redelivery.\"" },
        { t: 'callout', kind: 'interview', title: '30-second spoken answer: how do you build a safe receiver?', text: "\"Verify the signature on the raw body with a constant-time compare and reject old timestamps. Persist the event, return 200 within a second or two, and process asynchronously from a queue. Deduplicate with a unique constraint on the event id, and make state updates conditional so order does not matter, ideally by fetching the current object from the provider's API. Run a periodic reconciliation job to catch missed events.\"" },
        { t: 'h', text: 'Follow-ups' },
        { t: 'list', ordered: false, items: [
          "**\"Why not just poll?\"** Wasteful and slow for rare events; but polling is the right backstop for completeness. Say 'webhooks for latency, polling for correctness'.",
          "**\"Can you guarantee exactly-once?\"** No. At-least-once delivery plus idempotent processing gives exactly-once effects.",
          "**\"What if your system is down for an hour?\"** The provider retries; on recovery process the backlog with rate limiting, then run reconciliation against the provider's list API.",
          "**\"How do you secure the endpoint?\"** HTTPS, HMAC with timestamp, constant-time compare, secret rotation, optional IP allow-list or mTLS, minimal permissions and rate limits on the endpoint.",
          "**\"How would you let customers receive 10,000 events per second?\"** Partition by customer endpoint, batch events per request, use an event bus or streaming API instead of one HTTP call per event.",
          "**\"What about a customer who is down for a week?\"** Disable after the retry window with a notification, retain events for replay, expose an events API."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Parsing JSON before verifying the signature,** then hashing the re-serialised body, which never matches.",
          "**Using `==` to compare signatures** instead of a constant-time function.",
          "**No timestamp check,** allowing replay of captured requests indefinitely.",
          "**Doing slow work inline** (calling three services, sending email) before responding, causing timeouts and retry storms.",
          "**No deduplication,** so a retried `order.created` ships two packages.",
          "**Assuming order:** applying `updated` events blindly, or treating `created` as always arriving before `updated`.",
          "**Returning 4xx or 5xx for events you simply do not care about.** Return 2xx for ignored event types so the sender does not retry or disable you.",
          "**Returning 200 before persisting** the event: if you crash after acknowledging, the event is lost forever.",
          "**Exposing the endpoint without any rate limit or size cap,** or trusting forwarded IP headers for allow-listing ([[proxies]]).",
          "**Following redirects and fetching arbitrary URLs as a sender,** creating an SSRF hole into your own network.",
          "**Hard-coding secrets and never rotating them,** or sharing one secret across all customers.",
          "**Not monitoring:** webhooks fail silently. Alert on delivery failure rates, queue age and endpoints disabled."
        ] }
      ]
    }
  ],
  takeaways: [
    "A webhook is an HTTP callback: the provider POSTs an event to a URL you register, giving near real-time notification without polling; you become the HTTP server and the provider becomes your client.",
    "Verify authenticity with HMAC-SHA256 over the raw request body plus a timestamp, using a constant-time comparison and a tolerance (about 5 minutes) to stop replay; support secret rotation and always use HTTPS.",
    "Delivery is at-least-once: senders retry with exponential backoff and jitter on any timeout or non-2xx, so duplicates are normal and receivers must be idempotent, deduplicating by event id with a unique constraint.",
    "Ordering is not guaranteed; make handlers order-independent by fetching the latest object, comparing versions, or enforcing state-machine transitions.",
    "Receivers should verify, persist, return 2xx fast and process asynchronously from a queue; return 2xx for event types you ignore.",
    "Use webhooks for speed and a periodic reconciliation poll for completeness; polling remains correct for few entities, closed networks and as a safety net.",
    "Senders need an outbox for durability, per-endpoint isolation with circuit breakers and rate limits, SSRF-safe URL handling, a delivery log with redelivery and retained events for replay.",
    "Exactly-once delivery does not exist over HTTP; at-least-once delivery plus idempotent processing yields exactly-once effects."
  ],
  interviewQuestions: [
    { q: 'How do you verify that an incoming webhook really came from the provider?', level: 'SDE-2', hint: 'HMAC over raw body with a timestamp.',
      answer: ["Shared secret per endpoint; the provider sends HMAC-SHA256 of timestamp plus raw body in a header.", "Receiver recomputes using the raw bytes (not re-serialised JSON), compares in constant time, and rejects timestamps outside a tolerance such as 5 minutes to stop replays.", "Use HTTPS, support secret rotation with overlapping signatures, optionally IP allow-listing or mTLS as extra layers.", "Also dedupe by event id and confirm high-stakes facts via the provider's API."] },
    { q: 'Webhook events arrive twice and sometimes out of order. How do you make your receiver correct?', level: 'SDE-2', hint: 'Idempotency and state-based processing.',
      answer: ["Dedupe with a processed_events table keyed by event id, inserted in the same transaction as the business update (unique constraint).", "Make updates conditional and state-based (UPDATE ... WHERE status = 'pending'), or fetch the latest object from the API and reconcile rather than trusting event order.", "Compare version or timestamp numbers on the object and ignore older events; enforce valid state transitions.", "Run a reconciliation job to repair missed events."] },
    { q: 'Design a webhook delivery system for your own SaaS with 50,000 customer endpoints.', level: 'SDE-2', hint: 'Outbox, queue, isolation, retries, SSRF, observability.',
      answer: ["Write events to an outbox in the same transaction as the change; relay to a queue partitioned by endpoint; workers sign and POST with a timeout.", "Retry with exponential backoff and jitter for a few days, then disable the endpoint and keep events for replay; DLQ and manual redelivery.", "Per-endpoint concurrency limits and circuit breakers so slow customers cannot starve others; rate limit outbound traffic.", "SSRF protections (block private ranges, resolve and pin IPs, no redirects), signing with per-endpoint secrets and rotation, delivery dashboard and an events API for reconciliation."] },
    { q: 'Webhooks vs polling: when would you pick each?', level: 'SDE-2', hint: 'Latency, efficiency, reachability, correctness.',
      answer: ["Webhooks for low-latency, infrequent events when you can expose a secure public endpoint; they avoid wasted requests.", "Polling when you cannot receive inbound traffic, entity count is small, or you need guaranteed completeness; cursor and ETag make it cheap.", "In practice combine them: webhooks as the fast path and polling/reconciliation as the correctness backstop.", "For high volume internal flows prefer queues or streams."] },
    { q: 'Your webhook endpoint takes 20 seconds to process each event and the provider keeps retrying, making things worse. What do you change?', level: 'SDE-2', hint: 'Acknowledge fast, process async.',
      answer: ["The handler exceeds the sender's timeout, so the sender sees failure and retries, multiplying load.", "Verify the signature, write the raw event to a durable queue or table and return 200 immediately; process in workers with their own retry and DLQ.", "Deduplicate by event id since retries already happened; scale workers and apply back-pressure with 429 and Retry-After if needed.", "Add monitoring of queue age and failure rates."] }
  ],
  quiz: [
    { q: 'Your signature check always fails, but the secret is correct. The handler uses `express.json()` and hashes `JSON.stringify(req.body)`. What is the most likely cause?', options: ['The secret has a trailing newline', 'The body was parsed and re-serialised, so the bytes differ from what the sender signed', 'HMAC-SHA256 is not supported', 'The timestamp is in the wrong timezone'], answer: 1, explain: "HMAC covers exact bytes. Parsing JSON and stringifying it again changes whitespace and key order. Capture the raw body (for example express.raw) and hash that." },
    { q: 'An attacker records a valid signed webhook and resends it every hour, causing your system to re-apply an old refund. Which control prevents this best?', options: ['Using a longer secret', 'Switching to HTTP/2', 'Blocking the attacker\'s IP address', 'Including a timestamp in the signed data, rejecting stale ones, and deduplicating by event id'], answer: 3, explain: "A valid signature stays valid unless the timestamp is part of it and checked. Dedupe by event id adds a second layer. A longer secret does not stop replay, and IP blocking is fragile." },
    { q: 'Your handler saves an order update, calls two other services, and then returns 200, taking about 25 seconds. The provider times out at 10 seconds. What happens?', options: ['The provider marks the attempt failed and retries, so the work runs again and load multiplies', 'The provider treats the late 200 as success', 'The provider disables retries', 'Nothing, 200 always counts'], answer: 0, explain: "The sender decides success by receiving a 2xx within its timeout. A slow handler causes duplicate deliveries. Acknowledge quickly after persisting, and process asynchronously with idempotency." },
    { q: 'You receive `order.updated` (state: shipped) and then `order.updated` (state: processing) 2 seconds later, because the first delivery was retried. What approach avoids moving the order backwards?', options: ['Always apply events in arrival order', 'Reject all but the first event ever', 'Compare the object version or timestamp, or fetch the latest state from the API, and ignore stale events', 'Ask the provider to guarantee global ordering'], answer: 2, explain: "Arrival order is not event order. Version checks or fetching the current object makes processing order-independent. Providers rarely guarantee ordering because it forces serialisation and head-of-line blocking." },
    { q: 'As a webhook sender, a customer registers `http://169.254.169.254/latest/meta-data/` as their endpoint. What is the risk and the defence?', options: ['No risk, it is just a URL', 'The signature will fail', 'The customer will receive duplicate events', 'SSRF: your delivery workers may reach internal or cloud metadata services; block private/link-local ranges, pin resolved IPs and refuse redirects'], answer: 3, explain: "Webhook URLs are attacker-supplied, so the delivery system can be abused to call internal addresses, including the cloud metadata service. Validate resolved IPs, pin them for the connection, require HTTPS and disable redirects." },
    { q: 'Your system was down for 6 hours. After recovery, you suspect some webhook events were never delivered after the provider\'s retry window. How do you recover?', options: ['Ignore it; webhooks are reliable', 'Run a reconciliation job that lists recent objects or events from the provider API and fixes drift, then resume normal webhook handling', 'Ask users to resubmit payments', 'Increase the HMAC tolerance'], answer: 1, explain: "Webhooks are at-least-once only within the retry window, so they need a polling or events-list backstop. Reconciliation repairs missed events and also validates your state against the source of truth." }
  ],
  flashcards: [
    { front: 'What is a webhook?', back: 'An HTTP callback: the provider POSTs an event to a URL you registered when something happens, instead of you polling. A reverse API.' },
    { front: 'How are webhooks authenticated?', back: 'HMAC-SHA256 of timestamp plus raw body with a shared secret, sent in a signature header; receiver recomputes and compares in constant time.' },
    { front: 'Why sign the timestamp too?', back: 'To prevent replay of a captured valid request; receivers reject timestamps outside a tolerance (about 5 minutes).' },
    { front: 'Delivery guarantee of webhooks', back: 'At-least-once: senders retry on timeouts and non-2xx, so duplicates occur. Receivers must be idempotent.' },
    { front: 'Receiver idempotency pattern', back: 'Unique constraint on event id in a processed_events table, inserted in the same transaction as the update; plus conditional state-based updates.' },
    { front: 'Why is webhook order not guaranteed?', back: 'Parallel delivery workers and independent retries reorder events. Use fetch-latest, version comparison or state transitions.' },
    { front: 'Respond fast, process later', back: 'Verify, persist to a queue or table, return 2xx within about a second; slow handlers cause timeouts and retry storms.' },
    { front: 'Typical sender retry policy', back: 'Exponential backoff with jitter over hours to days (Stripe: up to 3 days), then disable the endpoint and keep events for replay.' },
    { front: 'SSRF in webhook senders', back: 'Customer-supplied URLs can target internal addresses (metadata service). Block private ranges, pin resolved IPs, no redirects, HTTPS, dedicated egress.' },
    { front: 'Thin vs fat events', back: 'Fat events carry the object snapshot (fast, can be stale). Thin events carry ids and require an API fetch (fresh, less data exposure).' },
    { front: 'Webhooks vs polling', back: 'Webhooks: low latency, no wasted calls, need a public endpoint and give at-least-once unordered delivery. Polling: simple and complete but slow and wasteful. Combine: webhooks plus reconciliation poll.' }
  ],
  resources: [
    { title: 'Stripe docs: Webhooks', url: 'https://docs.stripe.com/webhooks', type: 'docs', author: 'Stripe', why: 'The reference implementation of signing, retries, duplicate handling and ordering guidance.', free: true },
    { title: 'GitHub docs: Webhooks', url: 'https://docs.github.com/en/webhooks', type: 'docs', author: 'GitHub', why: 'Shows a second signing scheme (X-Hub-Signature-256), delivery ids, redelivery and best practices.', free: true },
    { title: 'Standard Webhooks', url: 'https://www.standardwebhooks.com/', type: 'docs', author: 'Standard Webhooks contributors', why: 'An open specification for webhook headers, signatures and retry behaviour; useful when designing a sender.', free: true },
    { title: 'RFC 2104: HMAC: Keyed-Hashing for Message Authentication', url: 'https://www.rfc-editor.org/rfc/rfc2104', type: 'docs', author: 'IETF', why: 'The definition of HMAC that underpins webhook signing.', free: true }
  ],
  viz: []
});
