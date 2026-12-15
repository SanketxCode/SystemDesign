SDH.addTopic({
  id: "cs-notification-system",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Notification System",
  subtitle: "Deliver push, SMS and email reliably through providers you do not control, without spamming anyone or letting a marketing blast delay a login code.",
  level: 2,
  minutes: 45,
  importance: 3,
  tags: ["notifications", "push", "apns", "fcm", "email", "sms", "idempotency", "dlq", "fan-out", "outbox", "priority-queue"],
  prereqs: ["message-queues", "idempotency-exactly-once", "retries-backoff-jitter"],
  related: ["kafka-deep-dive", "outbox-pattern", "dead-letter-backpressure", "delivery-semantics", "rate-limiting-algorithms", "circuit-breaker-bulkhead", "webhooks", "pub-sub", "task-scheduling-workflows", "cs-rate-limiter", "cs-chat-system", "lld-notification"],
  summary: "A notification system accepts events from many internal services, applies user preferences, templates and limits, and delivers them over push, SMS and email through third-party providers. The design is a queue-centred pipeline with priority lanes, idempotent consumers, classified retries with a dead-letter queue, provider adapters with failover, throttled fan-out for broadcasts and a status trail fed by provider callbacks.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "Your order shipped. Someone signed in from a new device. Here is your one-time code. Forty percent off this weekend. Every product sends messages like these, and after a while every team has its own half-working sender: one calls the SMS vendor inline during checkout, another emails in a cron job, nobody honours the unsubscribe list consistently, and a marketing campaign once delayed password-reset emails by two hours." },
        { t: "p", text: "We are building the **shared notification platform** those teams call instead. Internal services say *what happened and for whom*; the platform decides *whether* to send, *over which channel*, *when*, renders the message, hands it to an external provider (APNs for Apple devices, FCM for Android and web, an SMS aggregator such as Twilio, an email service such as Amazon SES), and records what became of it." },
        { t: "p", text: "The interview is interesting because the last hop is **not yours**. Providers throttle, time out, go down, silently drop, and report results minutes later through callbacks. You must decide what to promise when you cannot know whether a message was delivered, and you must keep a flood of low-value messages from hurting the few that matter. Related: [[cs-chat-system]] delivers messages over connections you do own; [[lld-notification]] covers the class design." },
        { t: "callout", kind: "interview", title: "How to open", text: "Say: 'The core is an asynchronous pipeline: accept and persist quickly, then deliver through queues to per-channel workers. The hard parts are no duplicates and no losses across unreliable providers, priority isolation, and respecting user preferences.' That tells the interviewer you know this is a reliability problem, not an API wrapper." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Accept notification requests from internal services", "Single-recipient and broadcast (a segment or all users), immediate or scheduled."],
          ["Functional", "Channels: push (iOS, Android, web), SMS, email", "New channels (WhatsApp, in-app inbox) must plug in without redesign."],
          ["Functional", "User preferences, opt-outs and quiet hours", "Per category and channel; some categories (security) cannot be turned off."],
          ["Functional", "Templates with localisation", "Producers send a template id and variables, not finished text."],
          ["Functional", "Deduplication and frequency caps", "Retries by producers must not double-send; no user should get 20 promotions a day."],
          ["Functional", "Delivery tracking", "Accepted, sent, delivered, opened, failed, suppressed, with reasons."],
          ["Non-functional", "No lost notifications once accepted", "At-least-once processing end to end."],
          ["Non-functional", "Latency by class: security codes within a few seconds (p99 under 5 s to provider), transactional under a minute, bulk within hours", "Different classes, different promises."],
          ["Non-functional", "High availability of the accept API (99.99%)", "Producers must be able to hand off even when providers are down."],
          ["Non-functional", "Horizontal scale and burst tolerance", "Campaigns create sudden spikes."],
          ["Non-functional", "Isolation: bulk traffic never delays critical traffic; one failing provider never stalls the others", "The most important architectural property."]
        ], caption: "Requirements." },
        { t: "h", text: "Explicitly out of scope" },
        { t: "list", ordered: false, items: [
          "**Audience segmentation and campaign authoring UI.** We accept a segment id and can page through its members; choosing them belongs to a marketing tool.",
          "**Running our own mail servers or SMS gateways.** We integrate with providers and handle their feedback.",
          "**Real-time chat or presence** ([[cs-chat-system]]).",
          "**Content ML** (best send time, subject-line optimisation). The pipeline leaves a hook for it."
        ] },
        { t: "h", text: "Clarifying questions to ask" },
        { t: "list", ordered: true, items: [
          "Which channels, and what volume per channel per day? How large is the biggest broadcast and how fast must it go out?",
          "What latency do the different message types need? Is there an OTP use case?",
          "Which is worse for this product: a duplicate message or a missed one? Does it differ by category?",
          "Do users have preferences, quiet hours and legal opt-outs we must enforce? Which markets?",
          "Must we show delivery and open status to producers or users?",
          "One SMS and email vendor, or several for failover and cost routing?",
          "Who are the producers, and do we trust them to behave (quotas per team)?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **50 million daily active users**, **5 notifications per user per day**, channel mix **80% push, 18% email, 2% SMS**, a **5x peak factor** (notification traffic is burstier than page views), **1 KB** stored per notification including its status history, **90-day** retention of the delivery log, **1.5 devices** per user, a provider call that takes **200 ms** on average, and a marketing broadcast that should reach all 50 million users within **1 hour**." },
        { t: "calc", title: "Notification system: rates, storage, concurrency, cost", lines: [
          { label: "Notifications per day", expr: "5e7 x 5", result: "2.5e8" },
          { label: "Average rate", expr: "2.5e8 / 86,400", result: "~2,900 /s" },
          { label: "Peak rate (5x)", expr: "2,900 x 5", result: "~14,500 /s" },
          { label: "Push / email / SMS per day", expr: "2.5e8 x 80% / 18% / 2%", result: "2e8 / 4.5e7 / 5e6" },
          { label: "Broadcast rate to hit 1 hour", expr: "5e7 / 3,600", result: "~13,900 /s on top of normal traffic" },
          { label: "Combined peak (normal peak + broadcast)", expr: "14,500 + 13,900", result: "~28,400 /s" },
          { label: "Provider calls in flight at combined peak (Little's law)", expr: "28,400 /s x 0.2 s", result: "~5,700 concurrent requests" },
          { label: "Worker instances at 200 concurrent calls each", expr: "5,700 / 200", result: "~29 (provision ~60 for headroom and AZ loss)" },
          { label: "Delivery log per day", expr: "2.5e8 x 1 KB", result: "250 GB/day" },
          { label: "Delivery log, 90 days", expr: "250 GB x 90", result: "22.5 TB (before replication)" },
          { label: "Device tokens", expr: "5e7 x 1.5 x 200 B", result: "~15 GB" },
          { label: "Preferences", expr: "5e7 x 500 B", result: "~25 GB" },
          { label: "Dedup keys held for 24 hours", expr: "2.5e8 x 100 B", result: "~25 GB in Redis" },
          { label: "SMS spend at an assumed 0.01 USD per message", expr: "5e6 x 0.01", result: "~50,000 USD/day" }
        ], note: "Every input above is an assumption to state aloud. Provider prices and latencies vary widely by vendor and country; the point of the SMS line is the order of magnitude." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**Average load is small, bursts are not.** 2,900 per second is easy; a broadcast multiplies it several times in seconds. Queues must absorb the difference, and the broadcast must be **paced**, not dumped.",
          "**Workers are I/O bound.** 5,700 requests waiting on providers is a concurrency problem solved with async clients and connection reuse, not CPU.",
          "**Providers set the ceiling.** Each provider account has a rate limit or reputation limit; 13,900 emails per second may simply not be allowed. The throttle belongs in our system, and the real broadcast duration is set by the slowest quota.",
          "**The delivery log is the big data** (22.5 TB): write-heavy, queried by user or notification id, expiring by age. That is a wide-column store with TTL, not a relational table ([[nosql-types]]).",
          "**SMS is money.** At tens of thousands of dollars a day, frequency caps, dedup and abuse protection (SMS pumping on OTP endpoints) are cost controls, not niceties."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "Producers are internal services authenticated with service identity (mTLS or signed tokens); each has a quota and a list of categories it may send ([[authn-authz]]). The accept call does as little as possible: validate, persist, acknowledge." },
        { t: "h", text: "Send to one user" },
        { t: "code", lang: "text", code: "POST /v1/notifications\nAuthorization: Bearer <service token>\nIdempotency-Key: order-881:shipped\n\n{\n  \"user_id\": \"u_42\",\n  \"category\": \"order_updates\",\n  \"template_id\": \"order_shipped\",\n  \"params\": { \"order_id\": \"881\", \"eta\": \"2026-12-16\" },\n  \"channels\": [\"push\", \"email\"],        // optional: platform default for the category\n  \"priority\": \"transactional\",           // critical | transactional | bulk\n  \"send_at\": null,                        // optional schedule\n  \"expires_at\": \"2026-12-15T00:00:00Z\"    // do not send after this\n}\n\n202 Accepted\n{ \"notification_id\": \"ntf_01HX...\", \"status\": \"accepted\" }", caption: "202, not 200: accepted for delivery, not delivered. The idempotency key is derived from the business event, so a producer retry maps to the same notification." },
        { t: "list", ordered: false, items: [
          "**Idempotency.** `(producer, Idempotency-Key)` is unique. A repeat within the retention window returns the original `notification_id` with 202 and sends nothing new. A repeat with a *different body* returns 409.",
          "**Expiry** matters: a one-time code delivered 20 minutes late is useless and confusing. Every stage checks `expires_at`.",
          "**Errors.** 400 unknown template or missing variable (fail at accept time, not deep in the pipeline), 403 producer not allowed this category, 409 idempotency conflict, 429 producer over quota with `Retry-After`, 503 if the request cannot be durably stored.",
          "**Priority is restricted.** Only allow-listed producers may use `critical`; otherwise every team marks everything critical and the isolation is worthless."
        ] },
        { t: "h", text: "Broadcast, preferences, status" },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["POST /v1/broadcasts", "Send a template to a segment", "Returns `broadcast_id`; accepts a rate ceiling and a start window. Idempotent by key."],
          ["POST /v1/broadcasts/{id}:pause, :cancel", "Stop a campaign in flight", "Essential: a wrong campaign must be stoppable within seconds."],
          ["GET /v1/notifications/{id}", "Status per channel and attempt history", "Reads the delivery log."],
          ["GET /v1/users/{id}/notifications?cursor=&limit=50", "In-app inbox or support view", "Cursor on `(created_at, id)`; newest first ([[api-design-best-practices]])."],
          ["PUT /v1/users/{id}/preferences", "Opt in or out, quiet hours, time zone", "Takes effect for anything not yet handed to a provider."],
          ["POST /v1/users/{id}/devices", "Register or refresh a push token", "Upsert by device id; tokens rotate."],
          ["POST /v1/webhooks/{provider}", "Provider delivery callbacks", "Public endpoint; verify signatures, respond fast, process asynchronously ([[webhooks]])."]
        ], caption: "Supporting endpoints." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choice",
      blocks: [
        { t: "table", head: ["Table / structure", "Key and fields", "Store"], rows: [
          ["notifications", "PK `notification_id`; producer, user_id, category, template_id, template_version, params, priority, send_at, expires_at, status", "Wide-column (Cassandra, DynamoDB), TTL 90 days"],
          ["deliveries", "PK `notification_id`, CK `(channel, target)`; provider, provider_message_id, status, attempts, last_error, updated_at", "Same store"],
          ["user_notifications", "PK `user_id`, CK `created_at desc`; notification_id, summary", "Same store (inbox and support queries)"],
          ["provider_index", "PK `(provider, provider_message_id)` -> notification_id, channel, target", "Same store; webhooks arrive with only the provider's id"],
          ["idempotency", "PK `(producer, key)` -> notification_id, body hash; TTL", "Same store with conditional insert, Redis as a fast path"],
          ["preferences", "PK `user_id`; per (category, channel) enabled flag, quiet_start, quiet_end, time zone", "Relational (or KV) as source of truth, cached in Redis"],
          ["device_tokens", "PK `user_id`, CK `device_id`; platform, token, updated_at, valid", "KV store"],
          ["templates", "PK `(template_id, version, locale, channel)`; subject, body, variables schema", "Relational, cached in workers"],
          ["scheduled", "PK `time_bucket` (minute), CK `send_at, notification_id`", "KV store, polled by the scheduler"],
          ["outbox", "accepted events not yet published", "Same database transaction as the accept write (see below)"]
        ], caption: "Data model. The delivery log is written constantly and read by key; configuration data is small and needs correctness." },
        { t: "p", text: "**Why two kinds of database?** The delivery log takes several writes per notification (accepted, queued, sent, delivered), about 250 GB a day, is always accessed by a key, and should expire by age: a partitioned wide-column store with TTL fits exactly ([[b-tree-vs-lsm]]). Preferences and templates are small (tens of GB), change rarely, need constraints, auditing and correctness: a relational database is simpler and safer ([[db-selection-guide]])." },
        { t: "p", text: "**Partition keys.** `notifications` and `deliveries` partition by `notification_id` (uniform, and all attempts for one notification sit together). `user_notifications` partitions by `user_id` for the inbox. In Kafka, the partition key is also `user_id`, which keeps one user's messages in order within a lane and lets one consumer own that user's frequency counters at a time. The risk, a hot partition from one user receiving a flood, is bounded by the per-user cap." },
        { t: "h", text: "The dual-write problem at the front door" },
        { t: "p", text: "The accept handler must store the request **and** publish it to the queue. Writing the database and then publishing can lose the message if the process dies between the two; publishing first can deliver something that was never recorded. The fix is the **transactional outbox**: write the notification and an outbox row atomically, and let a relay (or change data capture) publish outbox rows to Kafka ([[outbox-pattern]], [[change-data-capture]]). Publishing may repeat, which is fine because consumers are idempotent." },
        { t: "p", text: "In a wide-column store without cross-partition transactions, keep the outbox marker on the notification row itself (`published = false`) and let the relay consume the table's change stream. The idempotency record lives in a different partition, so it needs care too: insert it first with the `notification_id` it reserves, then write the notification row, and when a retry finds the key, make sure the row exists (write it if not) before answering 202. Otherwise a crash between the two writes turns the producer's retry into a silent loss. The same reasoning applies on the producer's side: an order service should write 'order shipped' and 'notify the customer' in one local transaction." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design: naive, decoupled, hardened",
      blocks: [
        { t: "steps", title: "Evolution", items: [
          { title: "1. Call the provider inline", text: "Checkout calls the email API directly. A slow provider makes checkout slow, an outage loses messages, and every team re-implements preferences." },
          { title: "2. A notification service with one queue", text: "Producers hand off and return. Workers consume and call providers. Now a provider outage only delays. But one queue means a 50-million campaign sits in front of a login code, and a dead SMS vendor blocks workers that should be sending push." },
          { title: "3. Separate lanes by priority and channel", text: "A queue per (priority, channel), each with its own worker pool. Failure and backlog in one lane stay there: this is the bulkhead pattern applied to queues ([[circuit-breaker-bulkhead]])." },
          { title: "4. Harden", text: "Idempotent processing, classified retries with delay tiers, a dead-letter queue, per-provider throttles and failover, a scheduler for quiet hours, paced fan-out for broadcasts, and callback-driven status tracking." }
        ] },
        { t: "diagram", dir: "LR", caption: "The pipeline: accept and persist, route (preferences, template, caps), then per-channel lanes to provider adapters; callbacks close the loop.", nodes: [
          { id: "prod", label: "Producer services", kind: "service" },
          { id: "api", label: "Notification API", kind: "gateway", sub: "auth, idempotency" },
          { id: "db", label: "Notification store", kind: "db", sub: "log + outbox" },
          { id: "in", label: "Ingest topics", kind: "stream", sub: "per priority" },
          { id: "rt", label: "Router", kind: "worker", sub: "prefs, caps, channel" },
          { id: "cfg", label: "Prefs + templates", kind: "cache" },
          { id: "lanes", label: "Channel lanes", kind: "queue", sub: "priority x channel" },
          { id: "wk", label: "Channel workers", kind: "worker", sub: "render, send, retry" },
          { id: "prov", label: "APNs, FCM, SMS, email", kind: "external" },
          { id: "cb", label: "Callback receiver", kind: "service" },
          { id: "dlq", label: "Retry tiers + DLQ", kind: "queue" },
          { id: "sch", label: "Scheduler", kind: "cron", sub: "send_at, quiet hours" }
        ], edges: [
          { from: "prod", to: "api" },
          { from: "api", to: "db", label: "persist" },
          { from: "db", to: "in", label: "outbox relay" },
          { from: "in", to: "rt" },
          { from: "rt", to: "cfg" },
          { from: "rt", to: "lanes", label: "send now" },
          { from: "rt", to: "sch", label: "send later", dashed: true },
          { from: "sch", to: "in", dashed: true },
          { from: "lanes", to: "wk" },
          { from: "wk", to: "prov", label: "send" },
          { from: "wk", to: "dlq", label: "failures", dashed: true },
          { from: "dlq", to: "lanes", label: "retry", dashed: true },
          { from: "prov", to: "cb", label: "status", dashed: true },
          { from: "cb", to: "db", dashed: true }
        ] },
        { t: "h", text: "Core flow 1: one transactional notification" },
        { t: "sequence", caption: "From producer call to delivery status.", actors: [{ id: "p", label: "Producer" }, { id: "a", label: "Notification API" }, { id: "q", label: "Queues" }, { id: "r", label: "Router" }, { id: "w", label: "Push worker" }, { id: "v", label: "APNs / FCM" }], steps: [
          { from: "p", to: "a", text: "POST /v1/notifications (Idempotency-Key)" },
          { from: "a", to: "a", text: "validate, conditional insert of key, write notification + outbox" },
          { from: "a", to: "p", text: "202 {notification_id}", dashed: true },
          { from: "a", to: "q", text: "relay publishes to ingest.transactional", note: "at-least-once" },
          { from: "q", to: "r", text: "consume" },
          { from: "r", to: "r", text: "check expiry, preferences, quiet hours, frequency cap; choose channels and devices" },
          { from: "r", to: "q", text: "publish one delivery task per (channel, device)" },
          { from: "q", to: "w", text: "consume task" },
          { from: "w", to: "w", text: "claim delivery (conditional update to SENDING); render template" },
          { from: "w", to: "v", text: "send (HTTP/2)" },
          { from: "v", to: "w", text: "accepted, provider message id", dashed: true, note: "accepted by the provider, not yet seen by the user" },
          { from: "w", to: "w", text: "record SENT, then commit queue offset" }
        ] },
        { t: "p", text: "Narration. The API's only job is durability and speed. The router makes every *policy* decision in one place, so preferences and caps cannot be bypassed by a producer, and it expands one notification into delivery tasks (a user with two phones gets two push tasks). The worker claims the delivery before calling the provider and commits the queue offset only after recording the outcome, so a crash causes redelivery, never silent loss." },
        { t: "h", text: "Core flow 2: a provider fails" },
        { t: "sequence", caption: "SMS vendor errors trip a breaker and traffic moves to a secondary vendor.", actors: [{ id: "w", label: "SMS worker" }, { id: "a", label: "Vendor A" }, { id: "b", label: "Vendor B" }, { id: "t", label: "Retry tier" }, { id: "s", label: "Delivery log" }], steps: [
          { from: "w", to: "a", text: "send OTP" },
          { from: "a", to: "w", text: "503 (transient)", dashed: true },
          { from: "w", to: "s", text: "record attempt 1 failed (transient)" },
          { from: "w", to: "t", text: "re-enqueue with short jittered delay (critical lane)" },
          { from: "w", to: "w", text: "error rate crosses threshold: breaker for vendor A opens" },
          { from: "t", to: "w", text: "redeliver task" },
          { from: "w", to: "b", text: "send via vendor B (same notification id)" },
          { from: "b", to: "w", text: "accepted", dashed: true },
          { from: "w", to: "s", text: "record SENT via B" },
          { from: "w", to: "a", text: "later: half-open probe; restore if healthy", dashed: true }
        ] }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: no loss, few duplicates",
      blocks: [
        { t: "h", text: "What can we actually guarantee?" },
        { t: "p", text: "Exactly-once delivery to a phone is not achievable: a worker can call the provider, the provider accepts, and the worker dies before recording it. On restart it cannot know whether the message went out. Either it resends (possible duplicate) or it does not (possible loss). This is the two-generals problem in practical form ([[idempotency-exactly-once]], [[delivery-semantics]])." },
        { t: "compare", title: "Delivery policy for the ambiguous case", items: [
          { name: "At-least-once (resend if unsure)", pros: ["Nothing is lost.", "Simple: commit the offset only after recording success."], cons: ["Rare duplicates after crashes and timeouts."], useWhen: "OTPs, security alerts, transactional updates. Default." },
          { name: "At-most-once (never resend if unsure)", pros: ["No duplicates."], cons: ["Silent losses."], useWhen: "Marketing and other low-value messages where a duplicate annoys more than a miss." },
          { name: "Check with the provider before resending", pros: ["Fewest duplicates."], cons: ["Only possible if the provider offers lookup by a client reference or an idempotency key; many do not."], useWhen: "Providers that support it; verify per vendor." }
        ] },
        { t: "p", text: "**Decision: the policy is a property of the category.** The platform deduplicates everything it controls, and picks resend-or-drop only for the narrow window it cannot control. Saying this plainly is much stronger than claiming exactly-once." },
        { t: "h", text: "Deduplication at three points" },
        { t: "steps", title: "Where duplicates are stopped", items: [
          { title: "At accept", text: "Unique `(producer, idempotency_key)` with a conditional insert absorbs producer retries." },
          { title: "At routing", text: "Delivery task ids are deterministic: `notification_id:channel:device`. A redelivered ingest event produces the same ids, and the insert of an existing delivery row is a no-op. The router still republishes the task (it may have crashed between insert and publish), and it counts the frequency cap by notification id so a redelivery is not counted twice." },
          { title: "At sending", text: "A worker claims the row with a compare-and-set from PENDING to SENDING carrying a lease timestamp. A second consumer of the same task sees SENT and skips. If it sees SENDING with a live lease it must not just drop the task (the owner may be dead): it re-enqueues it to a retry tier to look again after the lease ends. If the lease expired (the first worker died), the category's policy decides whether to resend." }
        ] },
        { t: "p", text: "Push offers one more tool: a collapse identifier (`apns-collapse-id` on APNs, `collapse_key` or notification `tag` on FCM) lets a later message replace an earlier one instead of stacking, so an accidental repeat is much less visible. It is a display hint, not a delivery guarantee." },
        { t: "h", text: "Retries: classify first" },
        { t: "table", head: ["Failure", "Examples", "Action"], rows: [
          ["Permanent, target is dead", "APNs 410 Unregistered, FCM UNREGISTERED, invalid number, email hard bounce", "Do not retry. Mark the token or address invalid or suppressed so nothing else tries it."],
          ["Permanent, request is wrong", "Payload too large (push limit is about 4 KB), bad template output, authentication failure", "Do not retry per message; alert, because it is a bug or a config problem affecting many."],
          ["Throttled", "429, vendor rate limit", "Honour Retry-After, slow the whole lane, back off."],
          ["Transient", "5xx, connection errors, timeouts", "Exponential backoff with jitter, bounded attempts, then DLQ or alternate provider."],
          ["Expired", "`expires_at` passed while queued", "Drop and record EXPIRED. Never send a stale code."]
        ], caption: "Error classification drives everything." },
        { t: "h", text: "Delaying retries in a log-based queue" },
        { t: "p", text: "Kafka has no per-message delay, and sleeping inside a consumer blocks its whole partition. Use **retry tiers**: separate topics such as retry-30s, retry-5m and retry-1h, whose consumers hold each record until its due time and then republish to the lane. Records in one tier share a delay, so they are roughly in due order. Wait by pausing the partition while still polling, not by sleeping, so the consumer is not evicted from its group. A queue service with native delayed delivery or a delay-capable broker also works. After the final tier, the task goes to a **dead-letter queue** with its error history; operators fix the cause and replay, which is safe because sending is deduplicated ([[dead-letter-backpressure]])." },
        { t: "viz", id: "retry-backoff", caption: "Compare immediate retries, exponential backoff and backoff with jitter after a provider blip. Jitter is what stops thousands of workers retrying in step." },
        { t: "p", text: "Retries need a **budget** as well as backoff: if a provider is failing 80% of calls, retrying each task five times multiplies load on a sick dependency. A circuit breaker that stops calling and a retry ratio cap (for example retries no more than 10% of traffic) keep recovery possible ([[retries-backoff-jitter]])." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: priority, rate limits and broadcast fan-out",
      blocks: [
        { t: "h", text: "Priority isolation" },
        { t: "compare", title: "How to stop bulk from delaying critical", items: [
          { name: "One priority queue", pros: ["One thing to operate; strict ordering by priority."], cons: ["Log-based brokers do not reorder by priority; shared workers can all be busy with slow bulk calls; one failure mode for everything."], useWhen: "Small systems on a broker with native priorities." },
          { name: "Separate topics and separate worker pools per priority and channel (chosen)", pros: ["Hard isolation: critical workers are idle and ready even when bulk is hours behind.", "Independent scaling, alerting and throttling."], cons: ["More topics and deployments; some reserved capacity sits idle."], useWhen: "Default." },
          { name: "Shared pool with weighted consumption", pros: ["Better utilisation."], cons: ["Bulk can still occupy every connection or provider quota unless capacity is reserved."], useWhen: "Cost-sensitive setups, with a reserved minimum for critical." }
        ] },
        { t: "p", text: "Isolation must extend to **provider quota**. If bulk email and password-reset email share one account limit, separate queues do not help. Reserve a share of each provider's quota for critical traffic, or better, use separate accounts, sending domains and IP pools for transactional and marketing mail so that a campaign's spam complaints do not damage the reputation that delivers password resets." },
        { t: "h", text: "Three kinds of rate limit" },
        { t: "table", head: ["Limit", "Purpose", "Implementation", "When exceeded"], rows: [
          ["Per producer", "A buggy loop in one service cannot flood the platform", "Token bucket at the API ([[cs-rate-limiter]])", "429 to the producer"],
          ["Per user (frequency cap)", "Protect the user and the budget, for example 3 promotions a day, 5 OTPs per hour", "Counters in Redis keyed `cap:{user}:{category}:{window}`, checked in the router", "Suppress with a recorded reason; security categories have their own higher limit"],
          ["Per provider", "Stay within vendor quotas and warm-up limits", "Distributed token bucket shared by workers of that lane ([[rate-limiting-algorithms]])", "Workers slow down; the backlog waits in the queue"]
        ], caption: "Rate limits at three levels." },
        { t: "p", text: "Throttling to a provider produces **back-pressure**: workers consume only as fast as they may send, so the queue grows. That is intended. Alert on *age of the oldest message* per lane, not only depth, since age is what users feel. Phone-number OTP endpoints also need abuse controls (per-number, per-IP and per-country limits) because attackers trigger SMS to premium ranges to earn a share of your spend." },
        { t: "viz", id: "consumer-lag-backpressure", caption: "Raise the producer rate above what consumers can process and watch lag grow. This is a broadcast against a provider quota." },
        { t: "h", text: "Broadcasting to 50 million users" },
        { t: "p", text: "The wrong design loops over 50 million users inside the API request, or publishes 50 million messages as fast as possible into the same lane as everything else. Instead, a **fan-out job** treats the broadcast as a long-running, checkpointed task ([[task-scheduling-workflows]]):" },
        { t: "steps", title: "Paced fan-out", items: [
          { title: "Create", text: "Store the broadcast with its template version, segment id, rate ceiling and state (RUNNING, PAUSED, CANCELLED, DONE)." },
          { title: "Partition the audience", text: "Split the segment into ranges (by user id hash). Several fan-out workers each own ranges and page through them with a cursor, for example 1,000 users per page." },
          { title: "Emit at a controlled rate", text: "Each page is filtered against preferences in a batch read and published to the bulk lane. A token bucket enforces the rate, tuned to the slowest provider quota. The cursor is checkpointed after publishing." },
          { title: "Stay idempotent", text: "Task id `broadcast_id:user_id:channel`. A worker that crashes resumes from the last checkpoint and may republish one page; dedup absorbs it." },
          { title: "Allow stopping", text: "Workers check the broadcast state before each page, and channel workers check it before each send, so cancelling stops queued messages too." },
          { title: "Spread across time zones", text: "Schedule ranges by the users' local time so quiet hours are respected and the load is naturally smoothed." }
        ] },
        { t: "p", text: "Is this [[pub-sub]] with provider-side fan-out? FCM topic messaging can send one request that reaches all subscribers, which is much cheaper. The cost: you lose per-user preference filtering, frequency caps, personalisation and per-recipient status. Use it for coarse, non-personal announcements; use your own fan-out when those matter." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: preferences, templates, providers and tracking",
      blocks: [
        { t: "h", text: "Preferences and quiet hours" },
        { t: "p", text: "The router evaluates, in order: is the address valid and not suppressed (hard bounce, legal opt-out such as an SMS STOP reply or email unsubscribe); is the category mandatory (security and OTP skip user toggles and quiet hours); has the user enabled this category on this channel; is it quiet hours in the **user's** time zone; is the frequency cap reached. During quiet hours a message is **deferred** to the end of the window (written to the scheduler) if still useful, or **dropped** if it expires first. Jitter the release so that millions of deferred messages do not all fire at 08:00:00." },
        { t: "p", text: "Preferences are read on every notification, so cache them with write-through or explicit invalidation ([[cache-strategies]]). A stale cache that sends after an unsubscribe is a compliance problem (laws such as CAN-SPAM, GDPR and telecom consent rules differ by market), so invalidate on write and keep the TTL short. For queued messages, re-check the opt-out at send time for marketing categories." },
        { t: "p", text: "The **scheduler** keeps deferred and future sends in minute buckets. A poller claims a bucket, republishes due items to the ingest lane and marks them. Claiming by lease, plus idempotent routing, makes a duplicate claim harmless ([[cs-job-scheduler]])." },
        { t: "h", text: "Templates" },
        { t: "list", ordered: false, items: [
          "Producers send `template_id` and variables; the platform owns wording, localisation and channel variants (a 160-character SMS, a push title and body, an HTML email).",
          "Templates are **versioned and immutable**. The version is pinned at accept time so a retry or a deferred send renders what was intended, and an edit cannot half-change a running campaign.",
          "Validate variables against the template's schema at accept time. Escape values for the channel (HTML in email).",
          "Render in the worker just before sending: queues carry small payloads and each device gets its own locale."
        ] },
        { t: "h", text: "Providers and failover" },
        { t: "p", text: "Each provider sits behind an **adapter** with one interface (`send(task) -> accepted | permanent | transient | throttled`), so adding a vendor or channel changes no pipeline code." },
        { t: "table", head: ["Channel", "Providers", "Failover reality", "Feedback"], rows: [
          ["iOS push", "APNs (HTTP/2, token or certificate auth)", "No alternative to Apple for reaching iOS. Retry; for critical messages fall back to SMS or email.", "Synchronous response per request; 410 for dead tokens. No end-user delivery receipt."],
          ["Android and web push", "FCM (HTTP v1)", "Effectively one path on most Android devices. Same channel fallback.", "Synchronous errors; delivery data is limited."],
          ["SMS", "Twilio, Vonage and other aggregators", "Real failover and per-country routing between vendors.", "Status callbacks: sent, delivered, undelivered, failed (carrier dependent)."],
          ["Email", "Amazon SES, SendGrid and others", "Failover possible, but a second vendor needs domain authentication (SPF, DKIM, DMARC) and a warmed reputation in advance.", "Delivery, bounce and complaint events."]
        ], caption: "Failover means different things on different channels." },
        { t: "p", text: "Route with **health-based selection**: a circuit breaker per provider and region tracks error rate and latency, opens on failure, and probes with a trickle ([[circuit-breaker-bulkhead]]). Keep the secondary carrying a small share of real traffic all the time, otherwise it is an untested path that fails when you need it. Failover after a timeout can produce a duplicate, since the first vendor may have accepted the message: the category policy from deep dive 1 decides." },
        { t: "h", text: "Tracking delivery and opens" },
        { t: "p", text: "Status moves through ACCEPTED, QUEUED, SENDING, SENT (provider accepted), DELIVERED, OPENED, with FAILED, SUPPRESSED and EXPIRED as exits. Callbacks arrive late, duplicated and out of order, so updates are a **monotonic state machine**: apply an event only if it advances the status (a late 'sent' must not overwrite 'delivered'). The callback endpoint verifies the provider's signature, writes the raw event to a stream and returns 200 quickly; a consumer looks up `provider_index` and updates the log." },
        { t: "p", text: "Be honest about the data. Push providers confirm acceptance, not that a person saw anything; delivery and open for push need the app's SDK to report back. Email open tracking relies on a tracking pixel that privacy features prefetch or block, so treat opens as a weak signal and clicks as a better one. Feed suppression from this stream: bounces, complaints and dead tokens must update the address lists automatically." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling, failure handling and bottlenecks",
      blocks: [
        { t: "table", head: ["Scale or failure", "What breaks", "Mitigation"], rows: [
          ["10x volume (29k/s average)", "Kafka partition count, preference reads, delivery-log writes", "More partitions and consumers, preference cache, batch status writes, add log nodes."],
          ["100x broadcast pressure", "Provider quotas, not our hardware", "Negotiate quotas, more sending accounts and IPs, longer send windows, provider-side topics where acceptable."],
          ["Hot user (buggy producer loops on one user)", "One partition backs up", "Dedup and per-user caps suppress early; producer quota; drop with reason."],
          ["One provider down", "That lane backs up", "Breaker, secondary vendor or channel fallback; other lanes unaffected."],
          ["Kafka unavailable", "Publishing stops", "The API still accepts because requests are persisted; the outbox relay catches up afterwards. Critical messages can use a direct fallback path."],
          ["Notification store unavailable", "Cannot accept or record", "Return 503 so producers retry with their own outbox. Never accept what cannot be stored."],
          ["Redis (caps, dedup cache) down", "Caps and fast dedup lost", "The delivery table remains the authoritative dedup; fail open for critical categories, pause bulk rather than send without caps."],
          ["Worker crash", "In-flight tasks", "Redelivered from the queue; lease and policy handle the ambiguous ones."],
          ["Bad template or campaign", "Millions of wrong messages", "Preview and test send, ramp from 1%, pause and cancel controls, two-person approval for large audiences ([[deployment-strategies]])."],
          ["Region outage", "All lanes in the region", "Second region accepts and sends; replicate preferences and tokens; in-flight messages in the lost region wait or are replayed, with possible duplicates ([[multi-region-architecture]])."]
        ], caption: "Failure and scale matrix." },
        { t: "h", text: "Observability" },
        { t: "list", ordered: false, items: [
          "Per lane: age of oldest message, throughput, retry ratio, DLQ depth.",
          "Per provider: acceptance rate, latency, error codes, callback delay, bounce and complaint rates.",
          "End to end: time from accept to SENT by priority, as an SLO with alerts ([[slo-sla-sli]]); a synthetic canary notification to a test device every minute catches silent breakage ([[observability]])."
        ] },
        { t: "h", text: "Consistency and security" },
        { t: "p", text: "Delivery status is eventually consistent. The two places that need stronger guarantees are the idempotency insert and the delivery claim, both single-key conditional writes. Protect the platform itself: it can message every customer, so restrict producers and categories, audit broadcasts, keep provider credentials in a secrets manager, encrypt contact data, and keep message bodies with codes or personal data out of logs ([[security-fundamentals]])." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives we did not choose",
      blocks: [
        { t: "table", head: ["Alternative", "Why not", "When it wins"], rows: [
          ["Synchronous send from the producer", "Couples business latency and availability to providers; no central policy.", "A tiny app with one channel."],
          ["One queue for everything", "No isolation; campaigns delay codes.", "Low volume, single message class."],
          ["A database table as the queue", "Polling and lock contention at thousands per second; fine-grained replay is awkward.", "Modest volume, and it makes the outbox trivially transactional."],
          ["SQS or RabbitMQ instead of Kafka", "Not rejected on principle: per-message acks, delays and DLQs are built in and suit task queues. Kafka wins on replay, throughput and partition ordering.", "Teams that want less to operate; a very good answer ([[message-queues]], [[kafka-deep-dive]])."],
          ["A workflow engine per notification", "Durable timers and retries for free, but heavy overhead for 250 million simple sends a day.", "Multi-step journeys: send push, wait 10 minutes, send SMS if unopened."],
          ["Buy a notification vendor", "Less control over cost, routing and data.", "Early-stage products; often the right business answer."],
          ["Claim exactly-once delivery", "Not achievable across a third-party boundary.", "Never; offer dedup plus an explicit policy."],
          ["Pre-render all messages at fan-out", "Large queue payloads and stale content after edits.", "When rendering is expensive and identical for everyone."]
        ], caption: "Rejected options." },
        { t: "p", text: "The unifying idea: **accept cheaply, decide centrally, deliver asynchronously in isolated lanes, and record everything.** Each rejected option gives up one of those four." }
      ]
    },
    {
      id: "followups",
      title: "Interviewer follow-ups with strong answers",
      blocks: [
        { t: "h", text: "1. A user received the same message twice. Where do you look?" },
        { t: "p", text: "Check whether there are two notification ids (the producer used different idempotency keys, for example a random UUID per retry), one id with two device tokens for the same physical phone (stale token not cleaned), or one delivery with two attempts (timeout after acceptance, then resend or failover). Each has a different fix: keys derived from the business event, token dedup by device id, or a stricter policy for that category." },
        { t: "h", text: "2. How do you guarantee an OTP arrives within seconds during a campaign?" },
        { t: "p", text: "Dedicated critical topic and workers, reserved or separate provider quota, short expiry, fast retry with vendor failover, no quiet hours or marketing caps (but an abuse cap), and an SLO on accept-to-sent latency with a synthetic canary. The campaign cannot touch any of those resources." },
        { t: "h", text: "3. How do you cancel a campaign already half sent?" },
        { t: "p", text: "Set the broadcast to CANCELLED. Fan-out workers stop at the next page; channel workers check the cached state before sending queued tasks and record them as SUPPRESSED. Messages already accepted by providers cannot be recalled, though a push with a collapse id can be replaced by a correction." },
        { t: "h", text: "4. How would you add WhatsApp or an in-app inbox?" },
        { t: "p", text: "A new channel value, a lane, an adapter, template variants and preference entries. The API, router flow, retries and tracking are unchanged. The inbox is a write to `user_notifications` plus an optional live push over an existing connection ([[realtime-comms]])." },
        { t: "h", text: "5. A provider is slow but not failing. What happens?" },
        { t: "p", text: "In-flight requests accumulate and tie up concurrency. Set tight timeouts, cap concurrency per provider so it cannot exhaust shared resources, let the breaker treat slow calls as failures, and shift a share of traffic to the secondary. Watch oldest-message age ([[timeouts-load-shedding]])." },
        { t: "h", text: "6. How do you handle dead device tokens?" },
        { t: "p", text: "Mark them invalid when the provider says unregistered, refresh tokens when the app registers on launch, and prune tokens unused for a long period. Without this, a growing share of sends is wasted and provider throttling can follow." },
        { t: "h", text: "7. Can you preserve ordering, so 'delivered' never arrives before 'shipped'?" },
        { t: "p", text: "Partitioning by user keeps order through one lane's queue, but retries, multiple workers, different channels and the providers themselves can all reorder. Include timestamps in the content, use a collapse id so only the latest state shows, and drop a superseded update if a newer one was already sent. Do not promise strict ordering." },
        { t: "h", text: "8. How do you control SMS cost?" },
        { t: "p", text: "Prefer push with SMS as fallback when unread after a delay, cap per user and number, detect pumping patterns by country and prefix, route to cheaper vendors per destination, keep templates within one SMS segment, and report spend per producer." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "table", head: ["Dimension", "Merely adequate", "Strong hire"], rows: [
          ["Framing", "API, queue, workers, providers.", "States latency classes, isolation and the duplicate-versus-loss question before drawing."],
          ["Reliability", "'Kafka makes it reliable.'", "Outbox at accept, commit after recording, deterministic task ids, explicit ambiguous-window policy per category."],
          ["Failures", "Retry three times.", "Classifies permanent, throttled, transient; backoff with jitter; delay tiers; DLQ with replay; token cleanup."],
          ["Priority", "A priority field.", "Separate lanes, workers and provider quota, so bulk cannot affect OTP."],
          ["Fan-out", "Loop over users.", "Checkpointed, paced, cancellable fan-out with idempotent task ids and time-zone spreading."],
          ["User trust", "Has preferences.", "Order of checks, mandatory categories, quiet-hour deferral with jitter, legal opt-outs, frequency caps."],
          ["Providers", "Twilio and SES named.", "Adapters, breakers, realistic failover per channel, warm secondary, reputation."],
          ["Tracking", "Stores status.", "Monotonic state machine for out-of-order callbacks, honest about what delivered and opened mean."]
        ], caption: "Calibration." },
        { t: "h", text: "Common red flags" },
        { t: "list", ordered: false, items: [
          "Calling providers synchronously inside the producer's request.",
          "Promising exactly-once delivery.",
          "One queue for OTPs and campaigns.",
          "Retrying invalid tokens or bounced addresses forever.",
          "Sleeping in a Kafka consumer to delay a retry, stalling the partition.",
          "Proposing APNs as a failover for FCM on the same iPhone without understanding that the platform decides the path.",
          "Forgetting opt-out and quiet hours, or checking them only in the producer.",
          "No way to stop a broadcast."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second summary", text: "Producers call an API with an idempotency key; we persist the request with an outbox and return 202. A router applies suppression, preferences, quiet hours and caps, then emits deterministic delivery tasks into lanes split by priority and channel. Workers claim, render a pinned template version and call a provider adapter, committing only after recording the result. Failures are classified, retried with jittered delay tiers, dead-lettered, and routed around by circuit breakers. Broadcasts are paced, checkpointed and cancellable. Callbacks update a monotonic delivery state and feed suppression lists." }
      ]
    }
  ],
  takeaways: [
    "Accept fast and durably (202 plus transactional outbox), then deliver asynchronously; producers never wait on a third-party provider.",
    "Exactly-once delivery across a provider boundary is impossible: deduplicate at accept, routing and sending, then choose resend or drop per category for the ambiguous crash window.",
    "Isolate by priority and channel with separate queues, worker pools and provider quota so a campaign never delays a login code.",
    "Classify failures before retrying: dead targets are suppressed, throttles slow the lane, transient errors get exponential backoff with jitter through delay tiers, and exhausted tasks go to a replayable DLQ.",
    "Broadcasts are paced, checkpointed, cancellable fan-out jobs whose rate is set by the slowest provider quota, with task ids like broadcast:user:channel.",
    "Enforce suppression, preferences, quiet hours in the user's time zone and frequency caps in one central router; security categories bypass user toggles but not abuse limits.",
    "Failover is real for SMS and email vendors (if the secondary is kept warm) but not between APNs and FCM; fall back to another channel for critical push.",
    "Delivery status is a monotonic state machine fed by late, duplicated callbacks; 'accepted by provider' is not 'seen by user'."
  ],
  interviewQuestions: [
    { q: "Design a notification service for push, SMS and email.", level: "SDE-2", hint: "Accept, route, lanes, providers, feedback.", answer: ["Estimate ~2.9k/s average, ~14.5k/s peak plus broadcasts; 250 GB/day of delivery log.", "API with idempotency key, persist plus outbox, router for preferences and caps, lanes per priority and channel, provider adapters.", "Retries by error class, DLQ, breakers and vendor failover.", "Paced fan-out, scheduler for quiet hours, callback-driven status."] },
    { q: "How do you make sure a notification is neither lost nor sent twice?", level: "SDE-2", hint: "Name the window you cannot close.", answer: ["Outbox at accept and offset commit only after recording gives at-least-once.", "Dedup with producer idempotency key, deterministic task ids and a conditional claim before sending.", "A crash between provider acceptance and recording is unresolvable without provider support.", "Choose per category: resend transactional, drop marketing."] },
    { q: "How do you keep a marketing blast from delaying OTPs?", level: "SDE-2", hint: "Queues are not the only shared resource.", answer: ["Separate critical lane and worker pool.", "Reserved or separate provider quota and email sending reputation.", "Pace the blast with a token bucket to the provider limit.", "Alert on oldest-message age per lane and set an accept-to-sent SLO."] },
    { q: "What should happen when the SMS provider starts timing out?", level: "SDE-2", hint: "Protect yourself first, then route around.", answer: ["Tight timeouts and bounded concurrency per provider.", "Circuit breaker opens and traffic moves to a secondary vendor that is already warm.", "Backoff with jitter through retry tiers, a retry budget, DLQ after the limit.", "Accept possible duplicates from timeouts per category policy; drop expired codes."] },
    { q: "How would you send a notification to 50 million users?", level: "SDE-2", hint: "A long-running job, not a loop in a request.", answer: ["Checkpointed fan-out workers page through audience ranges.", "Batch preference filtering, rate-limit publishing to provider capacity, spread by time zone.", "Deterministic task ids so resumption is safe; pause and cancel checked at both stages.", "Ramp up from a small percentage; use provider topics only when personalisation is unnecessary."] },
    { q: "How do you implement quiet hours?", level: "SDE-2", hint: "Whose clock, what about expiry, and what happens at 8 a.m.?", answer: ["Store time zone and window per user; evaluate in the router.", "Defer via a scheduler with minute buckets, or drop if it would expire.", "Security categories bypass.", "Jitter release times to avoid a thundering herd and re-check opt-out at send time."] }
  ],
  quiz: [
    { q: "A worker calls the email provider, the provider accepts, and the worker crashes before recording SENT or committing the offset. What happens with an at-least-once design?", options: ["The message is lost", "The task is redelivered and may be sent again, so the category policy and dedup decide what to do", "The provider automatically rejects the second send", "The queue rolls back the provider call"], answer: 1, explain: "The offset was not committed, so the task returns. The worker finds a claim in SENDING and cannot know whether the call succeeded. Providers generally do not guarantee to reject repeats, and a queue cannot undo an external side effect." },
    { q: "OTP messages are delayed by 40 minutes whenever a campaign runs, even though OTPs have their own queue and workers. What is the most likely cause?", options: ["Both share the same provider account quota, which the campaign consumes", "OTP messages are too small", "Kafka orders messages across topics by size", "The idempotency keys collide"], answer: 0, explain: "Isolation must cover every shared resource. Separate queues do not help if the vendor throttles the account. Reserve quota or use separate accounts and sending identities for critical traffic." },
    { q: "To retry a failed send after 5 minutes, a Kafka consumer sleeps for 5 minutes before processing the message again. What is wrong?", options: ["Nothing", "Kafka deletes the message after one minute", "The whole partition is blocked behind it, delaying every other user's messages", "Sleeping changes the partition key"], answer: 2, explain: "A partition is consumed in order, so one sleeping message stalls all behind it, and long pauses can also get the consumer removed from its group. Publish to a delayed retry tier and move on." },
    { q: "APNs returns 410 Unregistered for a device token. What should the system do?", options: ["Retry with exponential backoff", "Fail over to FCM for the same token", "Move the task to the DLQ and replay it nightly", "Mark the token invalid and stop sending to it"], answer: 3, explain: "The token is permanently dead for this app. Retries and replays waste capacity, and FCM cannot use an APNs token. If the message is critical, another channel may be tried." },
    { q: "A producer generates a new random UUID as the Idempotency-Key on every HTTP retry. What is the effect?", options: ["Dedup still works because the body matches", "Retries create separate notifications and the user receives duplicates", "The API returns 409 for every retry", "The messages are merged by the provider"], answer: 1, explain: "Dedup is keyed on the idempotency key, which must be stable for one business event, such as order-881:shipped. A fresh key per attempt defeats it." },
    { q: "A delivery callback 'sent' arrives after the 'delivered' callback for the same SMS. How should the status be handled?", options: ["Overwrite with the latest arrival", "Apply an event only if it advances the status in the state machine, so 'delivered' stays", "Delete the record and resend", "Reject all callbacks after the first"], answer: 1, explain: "Callbacks can be duplicated and out of order. A monotonic state machine keeps the most advanced status; taking the last arrival would regress it." },
    { q: "A broadcast to 50 million users must not be resent in full if a fan-out worker crashes at 60% progress. What design achieves this?", options: ["Load all 50 million ids into memory first", "Publish everything in one transaction", "Checkpoint the cursor per audience range and give each task a deterministic id so a repeated page is deduplicated", "Restart the campaign with a new broadcast id"], answer: 2, explain: "The checkpoint limits rework to about a page, and deterministic ids make that rework harmless. A new broadcast id would make everything look new and resend it all." }
  ],
  flashcards: [
    { front: "Why return 202 from the send API?", back: "The request is durably accepted, not delivered. Delivery is asynchronous and depends on external providers." },
    { front: "What problem does the outbox solve here?", back: "Atomically recording a notification and publishing it: without it a crash between the two loses or invents messages." },
    { front: "Three dedup points?", back: "Producer idempotency key at accept, deterministic delivery task id at routing, conditional claim before sending." },
    { front: "Why is exactly-once delivery impossible?", back: "A crash after the provider accepts but before we record leaves us unable to know whether it was sent; we must choose to resend or drop." },
    { front: "How do you delay retries with Kafka?", back: "Retry topics per delay tier whose consumers wait until each record is due, then republish; never sleep in the main consumer." },
    { front: "Which failures should never be retried?", back: "Dead tokens, invalid numbers, hard bounces, malformed requests and expired messages." },
    { front: "How do you stop campaigns delaying OTPs?", back: "Separate lanes and workers per priority, plus reserved or separate provider quota and email reputation." },
    { front: "Can you fail over push between APNs and FCM?", back: "No for a given iOS device: Apple devices are reached through APNs (FCM forwards to it). Fall back to SMS or email for critical messages." },
    { front: "What makes a broadcast safe?", back: "Paced, checkpointed fan-out with deterministic task ids, pause and cancel checks, ramp-up and time-zone spreading." },
    { front: "How are out-of-order callbacks handled?", back: "A monotonic status state machine: apply only events that advance the state." }
  ],
  resources: [
    { title: "APNs: sending notification requests", url: "https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns", type: "docs", author: "Apple", why: "Headers for priority, expiry and collapsing, payload limits and the error responses your worker must classify.", free: true },
    { title: "Firebase Cloud Messaging", url: "https://firebase.google.com/docs/cloud-messaging", type: "docs", author: "Google", why: "Message types, topics, TTL and token management for the Android and web path.", free: true },
    { title: "Twilio: outbound message status callbacks", url: "https://www.twilio.com/docs/messaging/guides/outbound-message-status-in-status-callbacks", type: "docs", author: "Twilio", why: "A concrete example of asynchronous, out-of-order delivery status you have to model.", free: true },
    { title: "Amazon SES: monitoring your sending activity", url: "https://docs.aws.amazon.com/ses/latest/dg/monitor-sending-activity.html", type: "docs", author: "AWS", why: "Bounce, complaint and delivery events, which drive suppression and sender reputation.", free: true },
    { title: "Transactional outbox pattern", url: "https://microservices.io/patterns/data/transactional-outbox.html", type: "article", author: "Chris Richardson", why: "The pattern that makes 'record and publish' reliable at the front door.", free: true },
    { title: "Timeouts, retries, and backoff with jitter", url: "https://builder.aws.com/content/3EumjoZascWd1oZiEgL8ORlv3qE/timeouts-retries-and-backoff-with-jitter", type: "article", author: "Amazon Builders' Library", why: "Why retries can amplify an outage and how jitter and retry limits prevent it.", free: true }
  ],
  viz: ["retry-backoff", "consumer-lag-backpressure"],
  checked: '2026-12-13',
  sources: [
    { title: "Apple: Sending notification requests to APNs", url: "https://developer.apple.com/documentation/usernotifications/sending-notification-requests-to-apns", supports: "HTTP/2 requests, apns-collapse-id, 4 KB payload limit" },
    { title: "Apple: Handling notification responses from APNs", url: "https://developer.apple.com/documentation/usernotifications/handling-notification-responses-from-apns", supports: "410 means the device token is no longer active" },
    { title: "FCM: Error codes", url: "https://firebase.google.com/docs/reference/fcm/rest/v1/ErrorCode", supports: "UNREGISTERED for dead tokens and 429 QUOTA_EXCEEDED for throttling" },
    { title: "FCM: Collapsible message types", url: "https://firebase.google.com/docs/cloud-messaging/customize-messages/collapsible-message-types", supports: "collapse_key lets a newer message replace an older one" },
    { title: "FCM: Topic messaging", url: "https://firebase.google.com/docs/cloud-messaging/topic-messaging", supports: "One publish reaches all topic subscribers; optimised for throughput over latency" },
    { title: "Twilio: Outbound message status in status callbacks", url: "https://www.twilio.com/docs/messaging/guides/outbound-message-status-in-status-callbacks", supports: "sent, failed, delivered and undelivered message statuses" },
    { title: "Amazon SES: Monitoring your sending activity", url: "https://docs.aws.amazon.com/ses/latest/dg/monitor-sending-activity.html", supports: "Bounce, complaint and delivery events; high rates jeopardise sending" },
    { title: "microservices.io: Transactional outbox", url: "https://microservices.io/patterns/data/transactional-outbox.html", supports: "Recording and publishing atomically via an outbox relay" },
    { title: "Apple: Mail Privacy Protection", url: "https://www.apple.com/legal/privacy/data/en/mail-privacy-protection/", supports: "Apple Mail downloads remote content in the background, so tracking pixels are a weak open signal" }
  ]
});
