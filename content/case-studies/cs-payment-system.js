SDH.addTopic({
  id: "cs-payment-system",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Payment System",
  subtitle: "Move money through an unreliable network exactly once in effect, keep books that always balance, and prove it to an auditor.",
  level: 3,
  minutes: 60,
  importance: 3,
  tags: ["payments", "psp", "idempotency", "double-entry-ledger", "reconciliation", "webhooks", "pci", "refunds", "saga"],
  prereqs: ["idempotency-exactly-once", "transactions-acid", "saga-pattern", "back-of-envelope"],
  related: ["cs-digital-wallet", "cs-ticket-booking", "cs-flash-sale", "cs-uber", "outbox-pattern", "distributed-transactions", "retries-backoff-jitter", "webhooks", "security-fundamentals", "api-design-best-practices", "event-sourcing", "dead-letter-backpressure"],
  summary: "A payment system is a state machine wrapped around an external provider that can time out, repeat itself and lie by omission. The design hinges on idempotency keys end to end, an append-only double-entry ledger that always balances, careful handling of unknown outcomes, webhook processing that tolerates duplicates and reordering, and reconciliation against the provider and bank to catch whatever the real time path missed.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "We are designing the payment backend for a platform that sells things: an e-commerce site, a marketplace, a ride-hailing app. Customers pay by card or by a bank-based method; the platform must record the payment, tell the order system whether it succeeded, pay merchants or drivers their share, refund when asked, and answer questions from finance and auditors months later. We do not build a card network or a bank. We integrate one or more **Payment Service Providers (PSPs)** such as Stripe, Adyen, Razorpay or PayPal that talk to the card networks and banks on our behalf." },
        { t: "p", text: "The interesting problem is not moving bytes but **being right under failure**. The network between us and the PSP times out in the middle of a charge. The PSP sends the same webhook three times, or out of order. Our own service crashes after the PSP charged the card but before we recorded it. Each of those can lead to a customer charged twice, a customer charged but the order not fulfilled, or books that no longer match the bank. A strong answer treats those failures as the main subject." },
        { t: "callout", kind: "note", title: "Scope of this page", text: "This page designs the payment service that sits between an order system and PSPs: the checkout payment flow, ledger, webhooks, refunds and reconciliation. Wallet balances and peer-to-peer transfers are in [[cs-digital-wallet]]; how a booking system consumes payment results is in [[cs-ticket-booking]]; the general mechanics of idempotency are in [[idempotency-exactly-once]]." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Create a payment for an order and collect it through a PSP (card, bank, wallet methods)", "Authorize then capture, or one-step charge"],
          ["Functional", "Report the final outcome to the order system reliably", "Event-driven plus queryable status"],
          ["Functional", "Refund fully or partially, possibly several times, within limits", "Refund is its own state machine"],
          ["Functional", "Record every money movement in a double-entry ledger", "Source of truth for finance"],
          ["Functional", "Receive and process PSP webhooks (async results, disputes, refunds)", "Duplicate and out-of-order safe"],
          ["Functional", "Reconcile with PSP settlement reports and bank statements daily", "Detect and repair mismatches"],
          ["Functional", "Payouts to merchants or sellers (basic)", "Out of scope in depth"],
          ["Non-functional", "Correctness first: no double charge, no lost payment, no ledger imbalance", "Prefer to fail or pend rather than guess"],
          ["Non-functional", "Availability 99.99% of the payment-creation path; degrade by failing over PSPs", "A checkout outage is lost revenue"],
          ["Non-functional", "Auditability: immutable history of every state change and ledger entry, 7+ years", "Regulatory and dispute needs"],
          ["Non-functional", "Security: PCI DSS scope minimized, no raw card data stored, encryption, least privilege", "Tokenization via the PSP"],
          ["Non-functional", "Latency: p99 of our own overhead under 300 ms; the PSP call dominates", "Card authorization is assumed to take about 1 to 3 seconds end to end; it varies by issuer, method and 3-D Secure"]
        ], caption: "Requirements for the payment service." },
        { t: "h", text: "Explicitly out of scope" },
        { t: "list", ordered: false, items: [
          "Becoming a PSP or acquirer: connecting to card networks, issuer routing, clearing and settlement with banks.",
          "Subscription billing and dunning (retry schedules for failed renewals); we show the primitives they need.",
          "Detailed fraud models; we define the hook and the data flow.",
          "Tax calculation, invoicing, and regulatory reporting formats.",
          "Cross-border settlement and FX hedging; we include a multi-currency note."
        ] },
        { t: "h", text: "Clarifying questions worth asking" },
        { t: "list", ordered: false, items: [
          "Are we the merchant of record (we hold the money and pay sellers) or a gateway for merchants? (Affects the ledger: marketplace flows need payable accounts per seller.)",
          "One PSP or several? (Several needs an adapter layer and routing; we design for it.)",
          "Which methods: cards, bank transfers, wallets, UPI-style push payments? (Each has different sync and async behavior.)",
          "Authorize and capture separately, or charge immediately? (Marketplaces and travel often separate them.)",
          "Which regions and currencies, and what retention? (Drives PCI, data residency, and ledger design.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **5 million payments per day** at a mid-large marketplace (about 60 per second on average), a peak of **10x** on sale days, **4 ledger entries per successful payment** (customer funds, fee, merchant payable, plus a settlement-related leg), **2 webhooks per payment** on average (for example authorization result and settlement or dispute events), a **1 KB** payment record and **200 B** per ledger entry, an **idempotency key retention of 24 hours**, and a daily PSP settlement file with **one line per transaction at 200 B**." },
        { t: "calc", title: "Payment system: traffic, ledger growth, webhooks, reconciliation", lines: [
          { label: "Payments per day", expr: "assumption", result: "5e6" },
          { label: "Average payment QPS", expr: "5e6 / 86,400", result: "~58 /s" },
          { label: "Peak payment QPS (10x)", expr: "58 x 10", result: "~580 /s" },
          { label: "Ledger entries per day", expr: "5e6 x 4", result: "2e7 (20 million)" },
          { label: "Average ledger write rate", expr: "2e7 / 86,400", result: "~231 entries/s" },
          { label: "Peak ledger write rate", expr: "231 x 10", result: "~2,300 entries/s" },
          { label: "Ledger storage per day", expr: "2e7 x 200 B", result: "4e9 B = 4 GB/day" },
          { label: "Ledger storage per year", expr: "4 GB x 365", result: "~1.46 TB/year; ~10 TB over 7 years" },
          { label: "Payment records per year", expr: "5e6 x 1 KB x 365", result: "~1.8 TB/year" },
          { label: "Webhooks per day and average rate", expr: "5e6 x 2 = 1e7; 1e7 / 86,400", result: "~116 /s average; ~1,160 /s at 10x" },
          { label: "Idempotency store size (24 h)", expr: "5e6 x 1 KB", result: "~5 GB (fits in memory-backed store)" },
          { label: "Daily PSP settlement file", expr: "5e6 lines x 200 B", result: "~1 GB (a batch job, minutes to match)" },
          { label: "Time budget for a charge", expr: "PSP 1 to 3 s (assumed) + our overhead < 0.3 s", result: "checkout latency dominated by the PSP" }
        ], note: "Assumptions: 5M payments/day, 10x peak on sale days, 4 ledger entries and 2 webhooks per payment, 1 KB per payment, 200 B per ledger entry, 24 h idempotency retention. Real values vary by business; the point is the order of magnitude." },
        { t: "viz", id: "estimation-calculator", caption: "Raise payments per day to 50M and see which numbers move: still only about 600 average QPS and 15 TB of ledger per year. Payment systems rarely fail on volume." },
        { t: "h", text: "What the numbers tell us" },
        { t: "list", ordered: false, items: [
          "**Volume is modest.** 580 payments per second at peak and 2,300 ledger entries per second are within reach of a sharded relational database. We choose a database for **transactions and constraints**, not for write throughput.",
          "**Correctness, not scale, is the whole problem.** Every failure mode (timeouts, duplicates, crashes) multiplies by 5 million payments a day: a 0.01% unknown-outcome rate is 500 payments to resolve every day. That is why reconciliation is a core component, not an afterthought.",
          "**The PSP dominates latency and availability.** Our own tier adds tens of milliseconds; the card authorization takes seconds and can fail. Design for the PSP being slow, down, or wrong.",
          "**The ledger is append-only and grows about 4 GB per day**, so partition by time for archival, and by account or merchant for write distribution, and keep derived balances in a small table.",
          "**Webhooks arrive at a similar rate as payments** and must be accepted quickly (acknowledge with 200 within a couple of seconds, process asynchronously) or the PSP will retry and amplify load."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "The payment API is called by our order service and, indirectly, by browsers and mobile apps. Server-to-server calls use service authentication (mTLS or signed tokens, [[authn-authz]]). Client calls carry a user token, and card data never travels through us: the client sends the card number to the PSP's hosted fields or SDK and receives a **payment method token**. Our API deals only with tokens." },
        { t: "code", lang: "json", caption: "POST /v1/payments   Headers: Authorization: Bearer ..., Idempotency-Key: ord_88213-attempt-1", code: `{
  "order_id": "ord_88213",
  "amount_minor": 249900,
  "currency": "INR",
  "payment_method_token": "pmt_1Nf3xYz",
  "capture": "automatic",            // or "manual" for authorize-then-capture
  "customer_id": "cus_4410",
  "metadata": { "channel": "web" },
  "return_url": "https://shop.example/orders/ord_88213"
}

201 Created
{
  "payment_id": "pay_01HZXQ9M",
  "state": "REQUIRES_ACTION",        // or AUTHORIZED, CAPTURED, FAILED, PENDING
  "amount_minor": 249900,
  "currency": "INR",
  "next_action": { "type": "redirect", "url": "https://psp.example/3ds/abc" },
  "created_at": "2026-12-13T09:15:00Z"
}` },
        { t: "p", text: "Amounts are **integers in minor units** (paise, cents), never floating point, with an explicit ISO 4217 currency code; a decimal would let `0.1 + 0.2` problems into money. The `Idempotency-Key` is mandatory on every mutating endpoint. The server stores `(key, request hash, response)` for 24 hours or longer. Rules: same key and same request returns the **stored response** (including errors that were final); same key with a different body returns `422 idempotency_key_reuse`; same key while the first request is still running returns `409 request_in_progress` (or blocks briefly). Keys are scoped by merchant or caller identity so they cannot collide across tenants." },
        { t: "table", head: ["Endpoint", "Purpose", "Idempotency and notes"], rows: [
          ["POST /v1/payments", "Create and start a payment", "Required key; returns state and any next action (3-D Secure redirect)"],
          ["GET /v1/payments/{id}", "Current state", "Safe and cacheable for terminal states; includes `last_updated` and a version"],
          ["POST /v1/payments/{id}/capture", "Capture an authorized amount (full or partial)", "Required key; amount cannot exceed the authorization"],
          ["POST /v1/payments/{id}/void", "Cancel an authorization", "Required key; legal only before capture"],
          ["POST /v1/payments/{id}/refunds", "Refund part or all", "Required key; total refunds capped at captured minus refunded"],
          ["GET /v1/payments?order_id=&cursor=", "List payments for an order", "Cursor pagination, newest first ([[api-design-best-practices]])"],
          ["POST /v1/webhooks/{psp}", "Inbound PSP events", "Signature verification; dedupe on event id; always 2xx quickly after durable write"],
          ["GET /v1/ledger/entries?account=&cursor=", "Finance and audit read API", "Read-only, cursor paginated, strongly consistent"]
        ], caption: "Core endpoints." },
        { t: "code", lang: "json", caption: "Error behavior: stable machine codes, a retryable flag, and the same shape every time (RFC 9457 style).", code: `409 Conflict
{
  "type": "https://api.example/errors/request_in_progress",
  "title": "A request with this idempotency key is still being processed",
  "retryable": true,
  "retry_after_ms": 1500
}

402 Payment Required
{
  "type": "https://api.example/errors/card_declined",
  "title": "The card was declined",
  "decline_code": "insufficient_funds",
  "retryable": false          // do not retry the same card automatically
}` },
        { t: "p", text: "Error semantics matter more than usual. **Declines are final results, not errors to retry**: the API returns 402 with a decline code. **Timeouts and 5xx are unknown**, not failures: the client must retry with the **same** idempotency key, never create a new one. Our service distinguishes `FAILED` (definitively not charged) from `PENDING` (outcome not yet known) so the order system does not release inventory or ship goods on a guess." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choices",
      blocks: [
        { t: "p", text: "Use a **relational database** with strong transactions, constraints and mature tooling for audit: PostgreSQL or MySQL, with synchronous replication for the primary. Payment data has relational integrity (payments to refunds to ledger entries), needs multi-row atomic writes (a payment state change and its ledger entries commit together) and uniqueness constraints (idempotency, one ledger posting per payment event). A NoSQL store would force us to rebuild those guarantees in application code. NewSQL (CockroachDB, Spanner) is a reasonable choice if we need multi-region write availability, at the price of latency. See [[sql-vs-nosql]], [[db-selection-guide]]." },
        { t: "code", lang: "sql", caption: "Payments, attempts, idempotency, and webhook inbox.", code: `CREATE TABLE payments (
  payment_id      CHAR(26) PRIMARY KEY,           -- ULID
  merchant_id     BIGINT NOT NULL,
  order_id        VARCHAR(40) NOT NULL,
  amount_minor    BIGINT NOT NULL CHECK (amount_minor > 0),
  currency        CHAR(3) NOT NULL,
  state           VARCHAR(20) NOT NULL,           -- see state machine
  captured_minor  BIGINT NOT NULL DEFAULT 0,
  refunded_minor  BIGINT NOT NULL DEFAULT 0,
  psp             VARCHAR(20) NULL,
  psp_ref         VARCHAR(64) NULL,               -- id at the PSP
  version         INT NOT NULL DEFAULT 0,
  created_at      TIMESTAMP NOT NULL,
  updated_at      TIMESTAMP NOT NULL,
  CHECK (refunded_minor <= captured_minor),
  CHECK (captured_minor <= amount_minor)
);
-- At most one live payment per order; a declined one does not block a new try (PostgreSQL syntax).
CREATE UNIQUE INDEX one_live_payment_per_order ON payments (merchant_id, order_id)
  WHERE state NOT IN ('FAILED','VOIDED','EXPIRED');

CREATE TABLE payment_attempts (                   -- every try against a PSP, append-only
  attempt_id  CHAR(26) PRIMARY KEY,
  payment_id  CHAR(26) NOT NULL,
  psp         VARCHAR(20) NOT NULL,
  psp_idempotency_key VARCHAR(64) NOT NULL,       -- what we sent to the PSP
  outcome     VARCHAR(16) NOT NULL,               -- SUCCESS, DECLINED, ERROR, UNKNOWN
  raw_code    VARCHAR(40), created_at TIMESTAMP NOT NULL
);

CREATE TABLE idempotency_keys (
  scope        VARCHAR(40) NOT NULL,              -- merchant_id or caller
  idem_key     VARCHAR(80) NOT NULL,
  request_hash CHAR(64)    NOT NULL,
  status       VARCHAR(12) NOT NULL,              -- IN_PROGRESS, DONE
  response     JSON NULL,
  expires_at   TIMESTAMP NOT NULL,
  PRIMARY KEY (scope, idem_key)
);

CREATE TABLE webhook_inbox (                      -- durable receipt before processing
  psp VARCHAR(20), event_id VARCHAR(64), payload JSON, received_at TIMESTAMP,
  processed_at TIMESTAMP NULL,
  PRIMARY KEY (psp, event_id)                     -- natural dedupe
);` },
        { t: "h", text: "The payment state machine" },
        { t: "p", text: "A payment is a state machine, and every transition is a conditional update on `(payment_id, version)` with an event appended to an audit table. Illegal transitions are rejected. A simplified card flow:" },
        { t: "table", head: ["State", "Meaning", "Allowed next states"], rows: [
          ["CREATED", "Row exists, nothing sent to a PSP yet", "PENDING, FAILED"],
          ["REQUIRES_ACTION", "Customer must complete 3-D Secure or a redirect", "AUTHORIZED, CAPTURED, FAILED, EXPIRED"],
          ["PENDING", "Request sent; outcome unknown or asynchronous", "REQUIRES_ACTION, AUTHORIZED, CAPTURED, FAILED (resolved by response, webhook, query or reconciliation)"],
          ["AUTHORIZED", "Funds reserved at the issuer, not yet captured", "CAPTURED, VOIDED, EXPIRED"],
          ["CAPTURED", "Money will move (settles in the next batch)", "PARTIALLY_REFUNDED, REFUNDED, DISPUTED, SETTLED"],
          ["FAILED / VOIDED / EXPIRED", "Terminal, no money moved", "none"],
          ["SETTLED / PARTIALLY_REFUNDED", "Money has moved (or part returned); still refundable and disputable", "PARTIALLY_REFUNDED, REFUNDED, DISPUTED"],
          ["REFUNDED", "Fully returned; refunds have their own states", "none (disputes may reopen via DISPUTED)"]
        ], caption: "Payment states. `PENDING` is the honest place to be when we do not know the outcome." },
        { t: "h", text: "The double-entry ledger" },
        { t: "p", text: "Every movement of money is recorded as a **transaction** with two or more **entries** whose debits equal credits, in one currency. Account balances are derived from entries, never overwritten. Accounts include customer-facing liabilities (merchant payable), assets (PSP receivable, bank), and revenue (fees)." },
        { t: "code", lang: "sql", caption: "Append-only ledger. A posting is atomic: all entries of a transaction commit or none do.", code: `CREATE TABLE ledger_accounts (
  account_id   BIGINT PRIMARY KEY,
  kind         VARCHAR(12) NOT NULL,       -- ASSET, LIABILITY, REVENUE, EXPENSE
  owner_ref    VARCHAR(40) NOT NULL,       -- e.g. 'merchant:991' or 'psp:acme:receivable'
  currency     CHAR(3) NOT NULL
);

CREATE TABLE ledger_txns (
  txn_id      CHAR(26) PRIMARY KEY,
  source_type VARCHAR(20) NOT NULL,        -- PAYMENT_CAPTURE, REFUND, PAYOUT, FEE ...
  source_id   VARCHAR(40) NOT NULL,        -- payment_id, refund_id
  created_at  TIMESTAMP NOT NULL,
  UNIQUE (source_type, source_id)          -- posting is idempotent per business event
);

CREATE TABLE ledger_entries (
  entry_id   BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
  txn_id     CHAR(26) NOT NULL,
  account_id BIGINT NOT NULL,
  direction  CHAR(1) NOT NULL,             -- 'D' or 'C'
  amount_minor BIGINT NOT NULL CHECK (amount_minor > 0),
  currency   CHAR(3) NOT NULL,
  created_at TIMESTAMP NOT NULL
);
CREATE INDEX entries_by_account ON ledger_entries (account_id, entry_id);` },
        { t: "p", text: "Worked example. A customer pays INR 1,000 for goods from merchant M. Our fee is 2% (INR 20). The PSP will settle INR 1,000 minus its own cost later; for simplicity we book the gross. Entries for the capture transaction: **Debit** `psp_receivable` 1,000 (an asset: the PSP owes us); **Credit** `merchant_payable:M` 980 (a liability: we owe the merchant); **Credit** `fee_revenue` 20. Debits 1,000 equal credits 1,000. Later, when the PSP settles to our bank: **Debit** `bank` 1,000, **Credit** `psp_receivable` 1,000. A refund of INR 300 reverses proportionally: **Debit** `merchant_payable:M` 294, **Debit** `fee_revenue` 6, **Credit** `psp_receivable` 300 (or a refund-pending account until the PSP confirms). We never edit or delete an entry: corrections are new reversing transactions, so history is an audit trail." },
        { t: "p", text: "**Invariants we enforce:** the sum of debits equals the sum of credits per `txn_id` (checked by the posting function before commit and by a periodic verification job, because plain SQL cannot easily enforce a cross-row sum constraint); `UNIQUE (source_type, source_id)` so the same business event cannot post twice even if the code path runs twice; no entry is updated or deleted (revoke UPDATE and DELETE privileges on the table). A materialized `account_balances(account_id, balance, last_entry_id)` is updated in the same transaction for fast reads, and can always be rebuilt by summing entries." },
        { t: "h", text: "Sharding" },
        { t: "p", text: "At these volumes a single primary with replicas goes a long way, and we start there, partitioning the append-only entry and event tables by month for retention and scaling reads with replicas ([[sharding-partitioning]], [[replication]]). Do not month-partition `ledger_txns`, `payments` or `idempotency_keys` naively: PostgreSQL requires a unique index on a partitioned table to include the partition key (the primary key of `ledger_entries` then becomes `(created_at, entry_id)`), which would let the same business event or key appear once per month. When one primary is no longer enough, shard by **merchant_id** and keep each payment, its refunds, its idempotency records and its ledger postings on that shard, so state and ledger still commit together. Platform-wide accounts such as `psp_receivable` and `fee_revenue` then become one sub-account per shard, summed for reporting. Money that moves between merchants on different shards needs a cross-shard protocol; [[cs-digital-wallet]] explores that in depth." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "h", text: "Version 1: call the PSP inline" },
        { t: "p", text: "The order service calls the PSP SDK, waits, and stores `paid = true` on success. It is the first thing everyone builds and it contains every classic bug: a timeout after a successful charge leaves the order unpaid and prompts a retry that charges again; a crash between the PSP call and the database write loses the payment; there is no record of attempts; and nobody can reconcile with the bank." },
        { t: "h", text: "Version 2: a payment service with a state machine" },
        { t: "list", ordered: true, items: [
          "A dedicated **payment service** owns payments, attempts and idempotency. The order service calls it and never speaks to a PSP.",
          "**Persist intent before acting:** write the payment row (CREATED) and the idempotency record in one transaction, then call the PSP. A crash after that point leaves a payment that a recovery job can resume.",
          "A **PSP adapter** layer normalizes each provider's API, error codes and webhooks behind one interface, which also lets us fail over or route by cost and success rate.",
          "A **webhook receiver** persists events to an inbox table and acknowledges immediately; workers process them idempotently.",
          "A **ledger service** posts double-entry transactions when payment events occur, transactionally with the state change."
        ] },
        { t: "h", text: "Version 3: reliability, reconciliation and risk" },
        { t: "list", ordered: true, items: [
          "**Outbox** ([[outbox-pattern]]): payment state changes and the events announcing them are written in one transaction and relayed to Kafka, so the order service, notification service and analytics all learn about outcomes without dual-write bugs.",
          "**Recovery and status polling workers** scan PENDING payments older than a threshold and ask the PSP for the truth.",
          "**Reconciliation pipeline** compares our records with PSP settlement files and bank statements daily and reports or repairs differences (deep-dive 2).",
          "**Risk and fraud hook** before authorization: a synchronous call to a risk service with a strict time budget and a defined fail-open or fail-closed policy per merchant.",
          "**Tokenization and vault** through the PSP, keeping raw card data outside our systems (PCI scope reduction).",
          "**Multi-PSP routing** with circuit breakers ([[circuit-breaker-bulkhead]]) and health-based failover."
        ] },
        { t: "diagram", caption: "Full architecture. The ledger and payment database commit together; everything else reacts to events.", dir: "LR", nodes: [
          { id: "ord", label: "Order service", kind: "service" },
          { id: "cl", label: "Browser / app", kind: "client", sub: "PSP hosted fields" },
          { id: "gw", label: "API gateway", kind: "gateway", sub: "authn, limits" },
          { id: "ps", label: "Payment service", kind: "service", sub: "state machine" },
          { id: "risk", label: "Risk / fraud", kind: "service" },
          { id: "db", label: "Payments + ledger DB", kind: "db", sub: "ACID, sync replica" },
          { id: "ad", label: "PSP adapters", kind: "service", sub: "routing, breaker" },
          { id: "psp", label: "PSP(s)", kind: "external" },
          { id: "wh", label: "Webhook receiver", kind: "service", sub: "inbox, verify" },
          { id: "kf", label: "Kafka", kind: "stream", sub: "outbox relay" },
          { id: "rec", label: "Reconciliation", kind: "worker", sub: "daily batch" },
          { id: "files", label: "PSP / bank files", kind: "storage" }
        ], edges: [
          { from: "cl", to: "psp", label: "card -> token" },
          { from: "ord", to: "gw", label: "create payment" },
          { from: "cl", to: "gw", label: "confirm" },
          { from: "gw", to: "ps" },
          { from: "ps", to: "risk", label: "score", dashed: true },
          { from: "ps", to: "db", label: "txn: state + ledger" },
          { from: "ps", to: "ad", label: "charge" },
          { from: "ad", to: "psp", label: "idempotency key" },
          { from: "psp", to: "wh", label: "webhooks", dashed: true },
          { from: "wh", to: "ps", label: "inbox -> apply" },
          { from: "db", to: "kf", label: "outbox", dashed: true },
          { from: "kf", to: "ord", label: "PaymentSucceeded", dashed: true },
          { from: "files", to: "rec", label: "settlement" },
          { from: "rec", to: "db", label: "compare / adjust" }
        ] },
        { t: "h", text: "Core flow 1: create and capture a payment" },
        { t: "sequence", caption: "The happy path with the persistence order that makes crashes recoverable.", actors: [{ id: "o", label: "Order service" }, { id: "p", label: "Payment service" }, { id: "d", label: "Database" }, { id: "a", label: "PSP adapter" }, { id: "s", label: "PSP" }, { id: "k", label: "Kafka" }], steps: [
          { from: "o", to: "p", text: "POST /payments (Idempotency-Key, order, amount, token)" },
          { from: "p", to: "d", text: "TX1: insert idempotency IN_PROGRESS + payment CREATED; commit", note: "unique key: a duplicate request stops here and returns the stored result" },
          { from: "p", to: "d", text: "TX2: insert attempt (psp_idempotency_key = payment_id + attempt_no); state -> PENDING", note: "intent is durable before any network call" },
          { from: "p", to: "a", text: "charge(amount, token, idempotency key)" },
          { from: "a", to: "s", text: "POST /charges (Idempotency-Key)", note: "timeout set to a few seconds" },
          { from: "s", to: "a", text: "result: captured / declined / requires_action", dashed: true },
          { from: "a", to: "p", text: "normalized outcome", dashed: true },
          { from: "p", to: "d", text: "TX3: state -> CAPTURED (CAS on version); ledger posting; outbox row; idempotency DONE", note: "one transaction: state, ledger and event commit together" },
          { from: "p", to: "o", text: "201 {state: CAPTURED}", dashed: true },
          { from: "d", to: "k", text: "outbox relay: PaymentCaptured", dashed: true, note: "order, notification, analytics consume" }
        ] },
        { t: "p", text: "Narration. Transaction 1 makes the request idempotent: if the same key arrives again, the unique constraint stops duplicate work. Transaction 2 records the intent to call the PSP, with a PSP-level idempotency key we derive deterministically from our payment id and attempt number. Only then do we make the network call. If we crash right after the call, a recovery worker later finds a PENDING payment and either re-sends the charge using the **same PSP idempotency key** (the PSP returns the original result instead of charging again) or queries the PSP. Transaction 3 applies the outcome with a compare-and-set on the version and, in the same commit, posts ledger entries and writes the outbox event. The order service learns the result either from the synchronous response or from the event; both are the same fact." },
        { t: "h", text: "Core flow 2: an unknown outcome resolved by webhook" },
        { t: "sequence", caption: "The charge times out, the customer retries, and the webhook settles the truth.", actors: [{ id: "c", label: "Client" }, { id: "p", label: "Payment service" }, { id: "s", label: "PSP" }, { id: "w", label: "Webhook receiver" }, { id: "d", label: "Database" }], steps: [
          { from: "p", to: "s", text: "POST /charges (key K)", note: "PSP charges the card" },
          { from: "s", to: "p", text: "response lost: timeout", dashed: true, note: "outcome unknown" },
          { from: "p", to: "d", text: "state stays PENDING; schedule status check in 5 s" },
          { from: "p", to: "c", text: "202 PENDING (retry same Idempotency-Key later)", dashed: true },
          { from: "s", to: "w", text: "webhook: charge.succeeded (event E1)", dashed: true },
          { from: "w", to: "d", text: "INSERT webhook_inbox (psp, E1); ack 200", note: "duplicate E1 deliveries hit the primary key and are dropped" },
          { from: "w", to: "p", text: "worker applies event: PENDING -> CAPTURED, ledger, outbox, idempotency DONE", note: "idempotent transition; replays are no-ops; the stored response is updated too" },
          { from: "c", to: "p", text: "retry POST /payments (same key)" },
          { from: "p", to: "c", text: "200 stored response: CAPTURED", dashed: true }
        ] },
        { t: "p", text: "Narration. Because we sent the charge with a stable idempotency key, a re-send could never create a second charge. The webhook is one of three ways to learn the truth (response, webhook, status poll); all feed the same idempotent transition function so the order of arrival does not matter. The customer's retry reuses the idempotency key and receives the stored final answer. Nobody is charged twice and nothing is lost, even though our service never saw the PSP's response." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: idempotency, retries and the unknown outcome",
      blocks: [
        { t: "p", text: "Every network call in a payment can end in three ways: success, failure, or **unknown** (timeout, connection reset, 5xx without a body). Treating unknown as failure charges customers twice; treating it as success ships goods unpaid. The design principle is: **make every operation safely repeatable, then retry until the outcome is known.** See [[idempotency-exactly-once]], [[retries-backoff-jitter]]." },
        { t: "h", text: "Three idempotency layers" },
        { t: "table", head: ["Layer", "Key", "Protects against", "Mechanism"], rows: [
          ["Client to us", "Idempotency-Key header from the caller", "Double-click, app retry, load balancer retry", "Row in `idempotency_keys` inserted in the same transaction as the payment; unique constraint; stored response"],
          ["Us to PSP", "Deterministic key from payment_id + attempt", "Our retry after a timeout or crash", "Header understood by the PSP, which returns the first result for the same key"],
          ["PSP to us", "Event id of the webhook", "Duplicate or reordered webhooks", "Inbox table with primary key (psp, event_id); apply as idempotent state transition"],
          ["Inside our system", "Business event id (payment_id + type)", "Ledger posted twice by a replayed consumer", "UNIQUE (source_type, source_id) on `ledger_txns`"]
        ], caption: "Idempotency is needed at every boundary, each with its own key." },
        { t: "h", text: "Implementing the client-facing key correctly" },
        { t: "compare", title: "Where to enforce idempotency in the request path", items: [
          { name: "Check-then-insert in application code", pros: ["Easy to write"], cons: ["Race: two concurrent requests with the same key both see no row and both proceed", "Classic double-charge bug"], useWhen: "Never." },
          { name: "Unique constraint insert first (claim the key), then proceed", pros: ["The database serializes duplicates: the loser gets a duplicate-key error and returns the in-progress or stored result", "Survives crashes: the IN_PROGRESS row can be recovered", "Works with any SQL store"], cons: ["Need a policy for stuck IN_PROGRESS rows (timeout, recovery worker)", "The claim and the business write should share a transaction where possible"], useWhen: "Default and our choice." },
          { name: "Redis SETNX on the key with TTL", pros: ["Very fast and simple"], cons: ["Not durable across failover; the TTL may expire mid-request; two systems to keep consistent", "Cannot be in the same transaction as the payment row"], useWhen: "As a fast-path pre-check in front of the database claim, not as the only guard." }
        ] },
        { t: "p", text: "The request hash stored with the key detects misuse: the same key with a different amount returns 422, because it signals a client bug, and processing it silently could charge the wrong amount." },
        { t: "h", text: "Unknown outcomes: the resolution loop" },
        { t: "steps", title: "What we do when the PSP call times out", items: [
          { title: "Stay PENDING", text: "Do not mark failed. Return `202 PENDING` to the caller with guidance to poll or wait for the event. The order system holds inventory or fulfillment." },
          { title: "Retry the same request", text: "A background worker re-sends the identical request with the same PSP idempotency key on an exponential backoff with jitter. If the first attempt succeeded, the PSP returns the original result; if it never arrived, this one executes. PSPs keep keys only for a limited window (Stripe documents that keys may be removed after about 24 hours), so past that window never re-send: query instead." },
          { title: "Query by reference", text: "If the PSP offers a lookup by our idempotency key or merchant reference, query it instead of re-sending. Both paths converge on the same transition." },
          { title: "Wait for the webhook", text: "Webhooks are the third source of truth and usually arrive within seconds." },
          { title: "Escalate and reconcile", text: "If still unknown after a deadline (for example 15 minutes, or longer for asynchronous bank methods), mark `NEEDS_REVIEW`, alert, and let daily reconciliation against the settlement report decide. For some asynchronous methods the network or bank settles an unconfirmed request itself after its own timeout; check the method's documentation, and in those cases the PSP reports the final state." }
        ] },
        { t: "p", text: "**Exactly-once effect.** The network gives at-least-once at best. We get an exactly-once effect by combining at-least-once delivery with idempotent handlers: each external side effect (charge, refund, ledger posting, email) is guarded by a unique business key so a repeat is a no-op ([[delivery-semantics]])." },
        { t: "h", text: "Retries: what is safe to retry" },
        { t: "list", ordered: false, items: [
          "**Safe to retry with the same key:** network errors, timeouts, 5xx, 429 with backoff.",
          "**Not retryable:** declines (insufficient funds, invalid card, do not honor). A hard decline retried automatically can trigger issuer fraud rules. Soft declines may be retried later per policy.",
          "**Retry budgets:** cap attempts and total elapsed time; use exponential backoff with jitter; open a circuit breaker when a PSP's error rate crosses a threshold so we fail over rather than hammer it.",
          "**Switching PSPs after an unknown outcome is dangerous:** the first PSP may have charged. Only fail over to another PSP when the first attempt is known failed, or resolve it first; otherwise we create two real charges that idempotency keys cannot link."
        ] },
        { t: "callout", kind: "note", title: "Push-payment methods such as UPI (hedged)", text: "Bank-based push methods like India's UPI differ from cards: the customer approves in their bank app, the result is inherently asynchronous, and a request can stay pending for a while before the network returns a final status. The same design applies: persist intent, stay PENDING, resolve through callbacks and status-check APIs, and reconcile against settlement files. Consult the provider's documentation for exact timeouts and status semantics; do not hard-code assumptions in an interview beyond 'pending is a first-class state'." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: the ledger and reconciliation",
      blocks: [
        { t: "p", text: "A payments table says what we **believe** happened. The ledger says where every unit of money is. Reconciliation proves that our beliefs match the PSP and the bank. Together they are what lets finance close the books and an auditor trust the numbers." },
        { t: "h", text: "Why double entry" },
        { t: "list", ordered: false, items: [
          "**Self-checking.** Every transaction must balance. A bug that creates or destroys money shows up immediately as a nonzero sum.",
          "**Complete.** Money never appears from nowhere: every credit has a matching debit somewhere (a customer account, a clearing account, revenue).",
          "**Queryable history.** Balance of any account at any past time is the sum of its entries up to that time.",
          "**Immutable.** Corrections are reversing entries, which preserves the audit trail."
        ] },
        { t: "compare", title: "Balance-only vs entry-based storage", items: [
          { name: "Single balance column updated in place", pros: ["Simple reads and writes"], cons: ["No history, so you cannot explain or rebuild a balance", "Lost updates and double application are invisible", "Auditors reject it"], useWhen: "Never as the source of truth for money. Acceptable as a cache." },
          { name: "Append-only ledger entries with derived balances", pros: ["Complete audit trail; any balance can be rebuilt", "Idempotent posting via unique business keys", "Natural fit for event streams and reconciliation"], cons: ["Balance read requires a sum or a maintained running total", "Hot accounts (like the PSP receivable) become write hotspots"], useWhen: "Always for the books. Mitigate hot accounts with sub-accounts (sharded by hour or by merchant) that are summed for reporting." },
          { name: "Event sourcing as the system of record", pros: ["Even richer history; any projection can be rebuilt"], cons: ["Operational complexity; needs snapshots and schema evolution of events ([[event-sourcing]])"], useWhen: "When the team already runs event sourcing. The append-only ledger already provides the core benefit for money." }
        ] },
        { t: "h", text: "Posting rules" },
        { t: "list", ordered: true, items: [
          "A posting function takes a business event (for example `PaymentCaptured(payment_id)`) and produces the set of entries by a deterministic rule table. Hard-code nothing in the call sites.",
          "It runs inside the same database transaction as the payment state change. Either both commit or neither does. This is why payments and ledger share one database at our scale.",
          "It asserts `sum(debits) == sum(credits)` per currency before commit, and relies on `UNIQUE(source_type, source_id)` to make a replay a no-op.",
          "It updates `account_balances` in the same transaction with a version check, or writes only entries and lets a projector maintain balances if write contention is an issue.",
          "Negative balances are allowed in liability and clearing accounts only when the rules say so, enforced by constraints or in code."
        ] },
        { t: "h", text: "Reconciliation" },
        { t: "p", text: "Reconciliation answers: do our records, the PSP's records and the bank's records agree, and if not, why? It runs as a daily (or more frequent) batch job and has three parts." },
        { t: "steps", title: "Three-way reconciliation", items: [
          { title: "Internal consistency", text: "Payments in CAPTURED have a matching ledger txn; every ledger txn balances; account balances equal the sum of entries; refunded amounts never exceed captured. These are SQL checks run on our own data, and violations page an engineer." },
          { title: "Our records vs the PSP report", text: "Ingest the PSP's settlement or transaction report (CSV or API). Join on the PSP reference. Classify: matched, missing at PSP (we think captured, they do not), missing in our system (they charged, we have no record), amount or currency mismatch, status mismatch, fee difference. Allow for cut-off timing: a transaction at 23:59 may appear in tomorrow's file." },
          { title: "PSP payouts vs the bank statement", text: "The PSP pays net settlement amounts to our bank account, typically in batches that combine many transactions minus fees and refunds. Match the payout totals to bank credits. Differences usually mean a delayed payout, a holdback, or fees booked differently." }
        ] },
        { t: "table", head: ["Discrepancy", "Likely cause", "Automated action"], rows: [
          ["Missing in our system, charged at PSP", "We timed out and never learned the result; webhook lost", "Create the payment from the PSP record, post ledger, notify order system; or auto-refund if the order is already cancelled"],
          ["Captured here, missing at PSP", "We recorded success on a bad signal, or a test event leaked", "Flag for investigation; never auto-fix money"],
          ["Amount mismatch", "Partial capture, FX rounding, fee difference", "Post an adjustment to a variance account with a reason; require approval above a threshold"],
          ["Status mismatch (we say captured, PSP says refunded)", "Refund initiated in PSP dashboard", "Import the refund as an external refund and post the reversing ledger entries"],
          ["Duplicate at PSP for one order", "Idempotency key failure or fail-over charge", "Auto-refund the extra charge and raise an incident"]
        ], caption: "A reconciliation playbook with automated repairs for low-risk cases only." },
        { t: "p", text: "Reconciliation exists because the real-time path will never be perfect. Its output is both a repair mechanism and a **measurement**: the fraction of payments needing repair is a key health metric. A rising rate is an early warning of webhook loss or an integration bug. Keep raw PSP files in object storage as evidence ([[object-storage]]), and log every repair as a ledger transaction with an explicit reason." },
        { t: "h", text: "Refunds" },
        { t: "p", text: "A refund is a separate entity with its own state machine (REQUESTED, PENDING, SUCCEEDED, FAILED) and its own idempotency key. Rules: the sum of successful and pending refunds may not exceed the captured amount (enforced with a conditional update on `refunded_minor` guarded by the check constraint); refunds go back to the original payment method; the ledger posts the reversal when the refund **succeeds**, or posts to a `refund_pending` account at request time and clears it on success so the books never show money that is in flight as final. Partial refunds multiply the same machinery. Refund failures (closed card, expired window) need a fallback such as bank transfer or store credit, and a human queue." }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: order and payment consistency, webhooks, security and risk",
      blocks: [
        { t: "h", text: "Keeping orders and payments consistent: outbox plus saga" },
        { t: "p", text: "An order and a payment live in different services with different databases. We cannot use a distributed ACID transaction: the PSP is outside our system, so two-phase commit with it is impossible ([[distributed-transactions]]). We use a **saga** ([[saga-pattern]]) with an **outbox** ([[outbox-pattern]])." },
        { t: "viz", id: "saga-flow", caption: "Step through an order saga: reserve, pay, fulfil, and watch the compensating actions run when a step fails." },
        { t: "steps", title: "Order saga with payment", items: [
          { title: "Order created", text: "The order service inserts the order PENDING_PAYMENT and a row in its outbox in one transaction. The outbox relay publishes `OrderCreated`, and inventory is reserved (a local transaction in the inventory service, with a TTL)." },
          { title: "Payment requested", text: "The order service calls the payment API with idempotency key `order_id + attempt`. The payment service creates and drives the payment as described." },
          { title: "Payment outcome", text: "`PaymentCaptured` flows through the outbox on the payment side. The order service consumes it (idempotently, dedupe on event id) and moves the order to PAID, triggering fulfillment." },
          { title: "Compensation", text: "On `PaymentFailed`, the order service cancels and releases inventory. On an unknown outcome the order stays PENDING_PAYMENT and the reservation TTL is extended within a cap. If an order is cancelled while a payment is in flight, the saga issues a void or refund once the payment resolves; it never ignores the late result." }
        ] },
        { t: "p", text: "**Orchestration versus choreography.** Here a small orchestrator in the order service (a persisted state machine reacting to events) is easier to reason about and to display to support staff than a chain of services each reacting to the next. The cost is coupling to the orchestrator; the benefit is a single place that knows 'what state is this order in and why'." },
        { t: "h", text: "Webhooks done properly" },
        { t: "list", ordered: true, items: [
          "**Authenticate:** verify the signature (HMAC over the raw body with a shared secret, with timestamp tolerance to prevent replay) before anything else. Reject unsigned traffic. Allow-listing PSP IP ranges is an additional layer, not a substitute. See [[webhooks]].",
          "**Persist then acknowledge:** write the raw event to `webhook_inbox` (primary key `psp, event_id`) and return 200 immediately. Do not call other services inline, or a slow dependency makes the PSP retry and multiply load.",
          "**Process asynchronously and idempotently:** workers read the inbox, apply the state transition, and mark processed. Replays and duplicates are harmless because transitions are guarded by version and by business keys.",
          "**Tolerate reordering:** events may arrive out of order (refund before capture event). Apply transitions by comparing the payment's current state and the event's timestamp or sequence; park events that arrive too early and re-evaluate; or on any event, **fetch the current object from the PSP** and apply that state (the 'fetch, do not trust the payload' pattern), which makes ordering irrelevant at the cost of an extra API call.",
          "**Dead letters:** events that fail repeatedly go to a DLQ with alerting ([[dead-letter-backpressure]]); payment events must never be silently dropped.",
          "**Replay tooling:** keep raw events so engineers can re-run a day's inbox after a bug fix."
        ] },
        { t: "h", text: "PCI scope reduction and tokenization" },
        { t: "p", text: "The PCI DSS standard applies to any system that stores, processes or transmits cardholder data. The best strategy is to make our systems **never see it**. The browser or mobile SDK sends the card number directly to the PSP's hosted fields or iframe and gets back a token that is only meaningful to our PSP account. Our servers handle tokens, last four digits, brand, and expiry month and year for display. With that architecture our compliance scope shrinks a great deal (confirm the applicable self-assessment questionnaire with your PSP or assessor), but we still must secure the surrounding systems. Rules we enforce: no card numbers or CVV in logs, traces or error reports; TLS everywhere; secrets in a vault; least privilege and audited access to the payments database; field-level encryption for sensitive personal data; separate network segments for payment services. Network tokens and vaulting of tokens for recurring charges remain with the PSP. See [[security-fundamentals]] and the PCI Security Standards Council documents." },
        { t: "h", text: "Fraud and risk hook" },
        { t: "p", text: "Before authorization, the payment service sends a compact feature set (amount, customer age and history, device fingerprint, IP and geolocation, velocity counters, billing-shipping mismatch) to a risk service that returns `allow`, `review`, `challenge` (3-D Secure) or `deny` with a score. Design rules: a strict time budget (for example 150 ms) with a defined default if exceeded (merchant-configured: fail-open for low-value goods, fail-closed for high-risk categories); the decision and features are stored for audit; velocity counters live in Redis ([[rate-limiting-algorithms]] mechanics); the PSP's own risk checks and the card network's 3-D Secure are additional layers; and a feedback loop from disputes (chargebacks) retrains the model. Disputes arrive as webhooks; they open a DISPUTED state, freeze the related merchant payable, and trigger an evidence workflow." },
        { t: "h", text: "Multi-currency note" },
        { t: "list", ordered: false, items: [
          "Store the amount in the **presentment currency** the customer paid and the **settlement currency** the PSP pays out in, with the FX rate and its source timestamp recorded on the payment.",
          "Ledger transactions balance per currency. A conversion is its own transaction through an FX clearing account, so each currency sums to zero separately and the FX gain or loss is explicit.",
          "Respect each currency's minor unit (JPY has none, KWD has three decimal places) via a currency table, never a hard-coded factor of 100.",
          "Refunds in a different rate than the original capture create FX variance; book it to a variance account instead of rounding silently."
        ] }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Pressure", "What breaks", "Mitigation"], rows: [
          ["Sale-day spike (10x)", "Payment service threads blocked on slow PSP calls", "Bulkhead per PSP, tight timeouts, async processing for non-interactive methods, queue payment creation for batch flows, scale the stateless tier ([[auto-scaling]])"],
          ["PSP degradation", "Latency or error spike, success rate drops", "Circuit breaker per PSP and per method, routing to a secondary PSP for new payments (never for an unknown one), load shedding with a clear message"],
          ["Hot ledger account (PSP receivable)", "Every payment updates one row", "Do not update a running balance on the hot path; append entries only. Use sub-accounts (by minute or shard) summed for reporting; compute balances in a projector"],
          ["Ledger table growth (4 GB/day)", "Index size, slow queries, long backups", "Time partitioning by month; archive closed periods to object storage and keep summarized balances; indexes by (account, entry_id)"],
          ["Idempotency table growth", "Size and lookup cost", "Purge expired keys (24 h to 7 days) in small batches by expiry index; not day partitions, which would break the unique key across days"],
          ["Webhook storm (PSP retries after our outage)", "Receiver overwhelmed, inbox contention", "Receiver does the minimal durable write; autoscale; inbox table is append-only with a primary-key dedupe; rate shaping upstream with the PSP if available"],
          ["Reconciliation volume", "Daily 1 GB join takes hours as volume grows", "Partition by date and PSP, process in parallel in Spark or a warehouse job ([[batch-processing]]), incremental intraday reconciliation for high-risk merchants"],
          ["Regional outage", "Single primary region down", "Synchronous replica in a second availability zone; cross-region async replica with a documented RPO and a manual or automated promotion; payments in flight resolved by status query after failover ([[disaster-recovery]], [[multi-region-architecture]])"]
        ], caption: "What breaks and what we do." },
        { t: "h", text: "Consistency choices" },
        { t: "list", ordered: false, items: [
          "**Payment state and ledger:** one ACID transaction, synchronous replication; no eventual consistency allowed here.",
          "**Events to other services:** at-least-once via outbox, consumers idempotent, ordering per payment id (Kafka key = payment_id, see [[kafka-deep-dive]]).",
          "**Read APIs for terminal states:** may be served from replicas; for non-terminal states and any decision to retry or release, read the primary.",
          "**Reconciliation:** eventually correct within a day, which is why the real-time path must be right 99.99% of the time and reconciliation handles the remainder."
        ] },
        { t: "h", text: "Observability" },
        { t: "p", text: "Track by PSP, method and merchant: authorization success rate, decline mix, latency percentiles, count of payments in PENDING longer than 1, 5 and 60 minutes, webhook lag (event time minus processing time), reconciliation repair rate, and ledger imbalance (must be exactly zero, alert on any nonzero). Trace each payment with its id across services ([[observability]]). A dashboard showing the age distribution of PENDING payments is the single most useful operational view." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why not the alternative"], rows: [
          ["Primary store", "Relational with synchronous replica", "Dynamo-style NoSQL", "Needs multi-row atomicity and uniqueness; rebuilding them in application code is the classic source of money bugs"],
          ["Ledger model", "Append-only double entry", "Mutable balances with an audit log", "An audit log beside a mutable balance can diverge; the entries must be the truth"],
          ["PSP failure handling", "Stay PENDING, retry with the same key, reconcile", "Treat timeout as failure and retry with a new key", "Creates duplicate charges that no key can detect"],
          ["Cross-service consistency", "Saga with outbox and idempotent consumers", "2PC across order, payment and PSP", "PSP cannot participate; 2PC blocks and couples availability"],
          ["Webhook processing", "Inbox, ack fast, async apply, fetch-on-event", "Process inline in the HTTP handler", "Slow handlers cause PSP retries and duplicates; failures drop events"],
          ["Card data", "PSP tokenization, hosted fields", "Handle and vault cards ourselves", "Large PCI scope, big breach liability, little business value unless at PSP scale"],
          ["Idempotency enforcement", "Unique-constraint claim in the database", "Redis lock or check-then-act", "Race conditions and loss on failover"],
          ["Single vs multi PSP", "Adapter layer, multi-PSP capable", "Hard-wire one PSP", "Outage and cost exposure; but only add the second after the first is stable, because routing logic adds its own bugs"]
        ], caption: "What we chose and what we gave up." },
        { t: "h", text: "Authorize and capture versus single-step charge" },
        { t: "p", text: "Separating authorization from capture lets a merchant reserve funds and capture when goods ship, at the cost of expiry rules (authorizations lapse after days), partial capture logic and a larger state machine. One-step charging is simpler and fits digital goods. Marketplaces and travel typically separate them. The design supports both with the `capture` flag and the AUTHORIZED state." },
        { t: "h", text: "Build versus buy" },
        { t: "p", text: "Most companies buy the heavy parts: card acquiring, tokenization, 3-D Secure, and often subscription billing, and build the orchestration, ledger and reconciliation around them, because those encode the company's own business rules and are what finance depends on. Building a full processor is justified only at very large scale or in regulated niches. Mention open-source or commercial ledger databases (TigerBeetle, for example) as options when ledger throughput or hot accounts become the bottleneck, without claiming they are required." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions",
      blocks: [
        { t: "h", text: "A customer was charged twice. How could that have happened, and how do you prevent it?" },
        { t: "p", text: "Common root causes: the client generated a new idempotency key on retry; our server used check-then-insert and lost a race; after a timeout we retried with a new PSP key or failed over to another PSP; two different payments were created for the same order because the order id was not unique; or the webhook handler re-applied a capture. Prevention: stable keys scoped by order and attempt, unique-constraint claims, deterministic PSP keys, no failover on unknown outcomes, a unique index allowing only one live payment per order, and idempotent ledger posting. Detection: reconciliation flags two PSP charges for one order and auto-refunds the duplicate." },
        { t: "h", text: "How do you guarantee the ledger always balances?" },
        { t: "p", text: "At write time, the posting function builds all entries for a transaction from rules, asserts debits equal credits, and inserts them in one database transaction; there is no API to write a single entry. At rest, a scheduled job verifies the sum of debits equals the sum of credits globally and per transaction, and balances equal entry sums, alerting on any nonzero difference. Table permissions forbid UPDATE and DELETE so history cannot be edited. Corrections are reversing transactions, never edits." },
        { t: "h", text: "What if the database commits the payment state but crashes before the outbox relay publishes?" },
        { t: "p", text: "The outbox row is part of the same transaction, so it is durable. The relay (a poller or change data capture on the outbox table, see [[change-data-capture]]) resumes after restart and publishes it, possibly more than once. Consumers dedupe by event id, so the order service sees the event at least once and applies it once." },
        { t: "h", text: "How would you add a second PSP?" },
        { t: "p", text: "Define an adapter interface (authorize, capture, void, refund, get status, parse webhook, map error codes) and implement it per PSP. Add a routing layer choosing by method, currency, cost, and recent success rate, with circuit breakers. Keep the PSP name and reference on each attempt. Routing applies only to new payments or to a retry after a **known** failure. The ledger gets a receivable account per PSP. Reconciliation gains a file parser per PSP; this is typically the most work." },
        { t: "h", text: "How do you handle chargebacks and disputes?" },
        { t: "p", text: "The PSP sends a dispute webhook. We move the payment to DISPUTED, post ledger entries debiting merchant payable (or a dispute-holding account) for the disputed amount plus any fee, and open a case with a deadline to submit evidence (order, delivery proof, communication). If we win, a reversing posting restores the funds; if we lose, the hold becomes a final loss. Track dispute rate per merchant since networks penalize high rates." },
        { t: "h", text: "How do you keep the idempotency table from growing forever and what happens when a key expires?" },
        { t: "p", text: "Keys expire after a retention window (24 hours is typical, a week is safer for weekly retry jobs). After expiry a retry with the same key would be treated as new, so the payments table itself carries a stronger rule (one live payment per `merchant_id, order_id`, or an explicit client reference) to catch late duplicates. A purge job deletes expired keys in small batches using an index on expiry." },
        { t: "h", text: "How would you design the system for 100x the volume?" },
        { t: "p", text: "Shard payments by merchant, partition the ledger by account and time, introduce sub-accounts for hot accounts, move balances to a projected read model, move the webhook inbox and idempotency store to a horizontally scalable store with equivalent unique semantics, and parallelize reconciliation. The logic stays the same; the key change is replacing the single transaction that spans payment and ledger with a per-shard transaction plus a saga for cross-shard postings, as detailed in [[cs-digital-wallet]]." }
      ]
    },
    {
      id: "sde2-bar",
      title: "The SDE-2 bar",
      blocks: [
        { t: "table", head: ["Area", "Adequate", "Strong"], rows: [
          ["Framing", "Draws client, server, PSP", "States that failure behavior is the problem: timeouts, duplicates, crashes, and separates unknown from failed"],
          ["Idempotency", "Mentions an idempotency key", "Three layers (client, PSP, webhook), unique-constraint claim, request hash, stored response, deterministic PSP key, retention and expiry consequences"],
          ["Unknown outcomes", "Retries the call", "Stays PENDING, retries with the same key or queries by reference, waits for webhook, escalates to reconciliation, never fails over blindly to another PSP"],
          ["Ledger", "Stores a balance and a transactions table", "Append-only double entry, worked example that balances, idempotent posting, no updates or deletes, hot-account mitigation, derived balances"],
          ["Reconciliation", "Not mentioned or 'a cron job'", "Three-way (internal, PSP file, bank), discrepancy classes with repair policy, repair rate as a health metric"],
          ["Cross-service", "Calls the payment API inline from the order service", "Saga plus outbox, idempotent consumers, compensation on failure, orchestration choice justified"],
          ["Webhooks", "Exposes an endpoint", "Signature check, inbox with dedupe, ack fast and process async, reordering handled by fetch-on-event, DLQ and replay"],
          ["Security", "Says 'encrypt everything'", "Hosted fields and tokens to keep card data out of scope, no PAN in logs, secrets management, auditability"]
        ], caption: "Strong versus adequate answers." },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Using floating point for money.",
          "Treating a timeout as a failed payment and creating a new charge on retry.",
          "Updating a balance column in place with no entry history.",
          "Calling the PSP inside an open database transaction, or writing to the database and the message broker as two unrelated steps.",
          "Redis-only idempotency or check-then-insert races.",
          "Ignoring webhooks, or doing slow work in the webhook handler and returning 500 on any hiccup.",
          "No reconciliation, which means no way to detect that the books and the bank disagree.",
          "Storing card numbers and CVVs yourself."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second version", text: "A payment service owns a state machine in a relational database. Every request carries an idempotency key claimed by a unique constraint; intent is persisted before the PSP call, which carries its own deterministic idempotency key. Timeouts leave the payment PENDING and are resolved by retry with the same key, status query, webhook or reconciliation. State changes, double-entry ledger postings and an outbox row commit in one transaction; consumers are idempotent. Webhooks are verified, stored in an inbox, acknowledged fast and applied idempotently. Cards are tokenized at the PSP to keep PCI scope small. A daily three-way reconciliation against PSP files and bank statements catches whatever the real-time path misses." }
      ]
    }
  ],
  takeaways: [
    "A payment system is a correctness problem, not a throughput one: about 580 payments and 2,300 ledger entries per second at peak fit a sharded relational database. The design effort goes into failure semantics.",
    "Treat unknown (timeout) as a first-class state: stay PENDING, retry with the same idempotency key, query the PSP, wait for the webhook, then reconcile. Never treat a timeout as failure and never switch PSPs before the first attempt is resolved.",
    "Use idempotency at every boundary with a different key each time: client key claimed by a unique constraint, a deterministic PSP key from payment id and attempt, webhook event id in an inbox, and a business key on each ledger transaction.",
    "Record money in an append-only double-entry ledger: every transaction balances, entries are never edited, corrections are reversing transactions, and balances are derived. Post it in the same ACID transaction as the payment state change.",
    "Persist intent before the external call, and write state, ledger and outbox event in one transaction; use the outbox and idempotent consumers for an exactly-once effect across services.",
    "Webhooks must be signature-verified, durably stored, acknowledged quickly and applied asynchronously and idempotently; fetch the current object from the PSP to be immune to reordering.",
    "Reconciliation against PSP settlement files and bank statements is a required component: it repairs what real-time missed, and the repair rate is a health metric.",
    "Reduce PCI scope by never touching card data: hosted fields and tokens, no PAN in logs, secrets in a vault. Use integer minor units and explicit currency everywhere."
  ],
  interviewQuestions: [
    { q: "Design a payment system for an e-commerce platform that integrates with a PSP.", level: "SDE-2", hint: "Lead with failure modes: timeouts, duplicates, crashes, then state machine, idempotency and ledger.", answer: ["Payment service with a persisted state machine; intent written before the PSP call; idempotency keys at client, PSP and webhook boundaries.", "Double-entry append-only ledger posted in the same transaction as the state change; outbox to notify the order service.", "Unknown outcomes resolved by retry with the same key, status query, webhooks, and reconciliation.", "Tokenization via PSP hosted fields for PCI scope; multi-PSP adapter layer with circuit breakers."] },
    { q: "The PSP call times out. What does your system do, and how do you avoid charging twice?", level: "SDE-2", hint: "Timeout means unknown, not failed.", answer: ["Keep PENDING and return 202; do not release the order or create a new charge.", "Retry the identical request with the same PSP idempotency key (derived from payment id and attempt), or query by reference; the PSP returns the original outcome.", "Wait for the webhook as another source of truth; all sources feed one idempotent transition.", "After a deadline escalate to review and let reconciliation decide; do not fail over to another PSP until resolved."] },
    { q: "How does a double-entry ledger work and why is it better than updating a balance?", level: "SDE-2", hint: "Give a worked example that balances.", answer: ["Every transaction has entries whose debits equal credits; a capture of 1,000 debits PSP receivable 1,000 and credits merchant payable 980 and fee revenue 20.", "Balances are derived from entries; entries are append-only and corrections are reversals, giving a full audit trail and a self-checking invariant.", "Idempotent posting via a unique (source_type, source_id); hot accounts mitigated with sub-accounts."] },
    { q: "How do you process PSP webhooks reliably?", level: "SDE-2", hint: "Think duplicates, ordering, and slow handlers.", answer: ["Verify the HMAC signature with timestamp tolerance, persist raw event into an inbox keyed by (psp, event_id), return 200 immediately.", "Workers apply events idempotently with a version-guarded transition; on any event fetch the current object from the PSP to avoid ordering bugs.", "DLQ and alerting for repeated failures; raw events retained for replay."] },
    { q: "Explain reconciliation and why a real-time system still needs it.", level: "SDE-2", hint: "Three-way: internal, PSP file, bank.", answer: ["The real-time path will miss some outcomes (lost webhooks, bugs, manual actions at the PSP), so a daily batch compares our payments and ledger with the PSP settlement report and the PSP payouts with the bank statement.", "Classify discrepancies (missing on either side, amount, status, fee) with automated repairs for low-risk cases and tickets for the rest; allow for cut-off timing.", "The repair rate is a health metric and each repair is a ledger transaction with a reason."] },
    { q: "How do you keep an order and its payment consistent without a distributed transaction?", level: "SDE-2", hint: "Saga and outbox.", answer: ["Order saga: reserve inventory, request payment with an idempotency key, consume PaymentCaptured or PaymentFailed events, fulfil or compensate.", "Outbox in each service guarantees events are published if and only if the state change committed; consumers dedupe by event id.", "Late results after cancellation are handled by void or refund, never ignored."] }
  ],
  quiz: [
    { q: "Your payment service calls the PSP, which charges the card successfully, but the response is lost due to a network timeout. Your code marks the payment FAILED and the customer retries, creating a new payment with a new key. What is the result and the root cause?", options: ["The customer is charged twice because a timeout was treated as a definitive failure and the retry used a new idempotency key", "The PSP automatically reverses the first charge", "Nothing; the PSP deduplicates by card number", "The ledger will refuse the second posting"], answer: 0, explain: "A timeout is an unknown outcome. The right behavior is to stay PENDING and retry with the same key so the PSP can return the original result. Using a new key makes two independent legitimate charges; the PSP does not dedupe by card, and the ledger records both because they are different business events." },
    { q: "Two identical POST /payments requests with the same Idempotency-Key arrive concurrently. What is the correct way to ensure only one is processed?", options: ["SELECT the key; if missing, process, then INSERT", "Hold a Redis lock for 1 second", "Process both and let the PSP reject the duplicate", "Insert the key row first under a unique constraint; the loser gets a duplicate-key error and returns the in-progress or stored result"], answer: 3, explain: "Check-then-insert has a race window where both see no row. Claiming the key via a unique insert lets the database arbitrate. A short Redis lock can expire mid-request or be lost on failover, and relying on the PSP alone would still send two requests with possibly different PSP keys." },
    { q: "A capture of INR 1,000 with a 2% fee is posted as: Debit psp_receivable 1,000, Credit merchant_payable 980, Credit fee_revenue 20. A bug posts it twice due to a duplicated event. Which design feature turns the second posting into a no-op?", options: ["A CHECK constraint that amounts are positive", "UNIQUE (source_type, source_id) on the ledger transaction table", "Balances are stored in a single row", "Entries are indexed by account"], answer: 1, explain: "Both postings would balance, so double-entry alone does not catch a duplicate. A unique key on the business event makes the second insert fail and the handler treat it as already done. Positive amounts and indexes do nothing for duplicates." },
    { q: "Your webhook endpoint calls the order service, inventory service and email service inline before returning 200. During an email outage the PSP retries every webhook for hours. What is the best fix?", options: ["Increase the PSP's retry interval", "Remove signature verification to save time", "Persist the event to an inbox table keyed by event id, return 200 immediately, and process asynchronously with retries and a DLQ", "Return 200 even if the processing fails and discard the error"], answer: 2, explain: "Slow or failing downstream calls inside the handler cause timeouts and retries that amplify load. The inbox makes receipt durable and decouples processing. Discarding failures loses payment events, and removing signature checks opens the system to forged webhooks." },
    { q: "Daily reconciliation shows a payment captured at the PSP that does not exist in your database. What is the most likely cause and appropriate handling?", options: ["The PSP report is always wrong; ignore it", "A missed response and lost webhook; create the payment from the PSP record, post ledger entries, notify the order system, or refund automatically if the order was cancelled", "Delete the PSP transaction", "Wait for the customer to complain"], answer: 1, explain: "The money moved at the PSP, so the books must reflect it. Typical causes are a crash before persisting or a dropped webhook. Repair through the same posting path, then decide whether to fulfil or refund. Ignoring it leaves unexplained cash and a customer who paid for nothing." },
    { q: "Why are payment amounts stored as integer minor units with an explicit currency instead of decimal or float values?", options: ["Floating point cannot represent many decimal fractions exactly and currencies have different minor units, so exact integer arithmetic plus a currency code avoids rounding errors", "Integers use less disk space", "The PSP APIs forbid decimals", "Integers sort faster in indexes"], answer: 0, explain: "Binary floats cannot represent values like 0.1 exactly, causing drift in sums. Integers in minor units are exact; the currency code selects the right scale (JPY 0 decimals, KWD 3). Space and speed are irrelevant to the decision and many PSP APIs do use integers, but that is a consequence, not the reason." },
    { q: "The primary PSP is failing 30% of requests. A charge to it just timed out with unknown outcome. Which action is safe?", options: ["Immediately send the same payment to the secondary PSP", "Mark the payment FAILED and let the user retry", "Resolve the first attempt (retry with the same key or query it) before any other action; only route to the secondary PSP after it is known failed", "Send it to both PSPs and keep the faster result"], answer: 2, explain: "The first PSP may have charged the card. Sending to a second PSP creates a second real charge that no idempotency key links. Fail over only for new payments or for attempts known to have failed." }
  ],
  flashcards: [
    { front: "What do you do when a PSP call times out?", back: "Treat it as unknown: stay PENDING, retry with the same PSP idempotency key or query by reference, wait for the webhook, escalate to reconciliation. Never create a new charge or fail over blindly." },
    { front: "How do you enforce idempotency for a client-supplied key?", back: "Insert the key under a unique constraint first (in the same transaction as the payment); duplicates return the stored or in-progress response; store a request hash to reject key reuse with a different body." },
    { front: "State the double-entry rule with an example.", back: "Debits equal credits per transaction. Capture 1,000 with a 2% fee: Dr PSP receivable 1,000; Cr merchant payable 980; Cr fee revenue 20." },
    { front: "Why is the ledger append-only?", back: "Audit and rebuildability: balances are derived from entries, mistakes are fixed with reversing transactions, and UPDATE/DELETE are forbidden so history cannot be altered." },
    { front: "Why persist intent before calling the PSP?", back: "If we crash after the call we still have a PENDING payment and an attempt with a deterministic PSP key, so a recovery job can resume safely instead of losing or repeating the charge." },
    { front: "What does a webhook inbox do?", back: "Stores each verified event under a primary key (psp, event_id) before acknowledging, giving durable receipt, natural dedupe and replay, and decoupling slow processing from the PSP's retry clock." },
    { front: "What are the three parts of reconciliation?", back: "Internal consistency checks, our records versus the PSP settlement report, and PSP payouts versus the bank statement; repairs are ledger transactions with reasons." },
    { front: "How does tokenization reduce PCI scope?", back: "The card number goes from the browser straight to the PSP's hosted fields and returns a token; our servers never store, process or log card data." },
    { front: "Why can't you use 2PC for order plus payment?", back: "The PSP is an external system that cannot join a distributed transaction; use a saga with compensations (void, refund) and an outbox with idempotent consumers." },
    { front: "How do you avoid a hot ledger account?", back: "Append entries without maintaining a running balance on the hot path, use sub-accounts (by shard or time) summed for reporting, and project balances asynchronously." }
  ],
  resources: [
    { title: "Stripe: Designing robust and predictable APIs with idempotency", url: "https://stripe.com/blog/idempotency", type: "article", author: "Stripe", why: "The best short explanation of idempotency keys and safe retries for payment APIs.", free: true },
    { title: "Stripe API: Idempotent requests", url: "https://docs.stripe.com/api/idempotent_requests", type: "docs", author: "Stripe", why: "Concrete semantics: key reuse errors, stored responses and retention in a production API.", free: true },
    { title: "Stripe docs: Webhooks", url: "https://docs.stripe.com/webhooks", type: "docs", author: "Stripe", why: "Signature verification, retry behavior and handling duplicate or out-of-order events.", free: true },
    { title: "Square Engineering: Books, an immutable double-entry accounting database service", url: "https://developer.squareup.com/blog/books-an-immutable-double-entry-accounting-database-service/", type: "article", author: "Square", why: "A production account of building an append-only double-entry ledger service.", free: true },
    { title: "Hello Interview: Design a Payment System", url: "https://www.hellointerview.com/learn/system-design/problem-breakdowns/payment-system", type: "article", author: "Hello Interview", why: "An interview-oriented breakdown to compare against this design.", free: true },
    { title: "PCI Security Standards Council", url: "https://www.pcisecuritystandards.org/", type: "docs", author: "PCI SSC", why: "The source of the PCI DSS standard; read the scope and SAQ guidance to understand why tokenization helps.", free: true }
  ],
  sources: [
    { title: 'Stripe API: Idempotent requests', url: 'https://docs.stripe.com/api/idempotent_requests', supports: 'Stripe saves the status and body of the first request for a key and returns it on retries (including 500 errors), compares parameters and errors if they differ, allows keys up to 255 characters, and removes keys after at least 24 hours (API v1).' },
    { title: 'Stripe docs: Webhooks', url: 'https://docs.stripe.com/webhooks', supports: 'Endpoints should return 2xx quickly before complex logic; signatures are verified over the raw body with a timestamp (default 5 minute tolerance) against replay; events can be delivered more than once and out of order, so log event ids and fetch the latest object; live-mode retries run up to three days with exponential backoff.' },
    { title: 'Stripe docs: Place a hold on a payment method (capture later)', url: 'https://docs.stripe.com/payments/capture-later', supports: 'Card authorizations expire (typically 7 days for online card payments) and uncaptured funds are released, so authorize-then-capture needs expiry handling.' },
    { title: 'Stripe docs: Currencies', url: 'https://docs.stripe.com/currencies', supports: 'Amounts are expressed in the currency minor unit as integers, and zero-decimal currencies such as JPY take the amount unchanged.' },
    { title: 'SIX Group: ISO 4217 currency list (maintenance agency)', url: 'https://www.six-group.com/dam/download/financial-information/data-center/iso-currrency/lists/list-one.xml', supports: 'ISO 4217 minor-unit exponents: JPY 0, INR 2, KWD 3.' },
    { title: 'Stripe docs: Dispute and fraud card monitoring programs', url: 'https://docs.stripe.com/disputes/monitoring-programs', supports: 'Card networks run monitoring programs for merchants whose dispute or fraud levels are high.' },
    { title: 'PCI Security Standards Council: PCI DSS', url: 'https://www.pcisecuritystandards.org/standards/pci-dss/', supports: 'PCI standards apply to entities that store, process or transmit payment account data.' },
    { title: 'PostgreSQL docs: Table partitioning, limitations', url: 'https://www.postgresql.org/docs/current/ddl-partitioning.html', supports: 'A unique or primary key constraint on a partitioned table must include all partition key columns.' },
    { title: 'RFC 9457: Problem Details for HTTP APIs', url: 'https://www.rfc-editor.org/rfc/rfc9457.html', supports: 'A standard JSON error shape with type and title members, which the example error bodies follow.' }
  ],
  checked: '2026-12-15',
  viz: ["saga-flow", "estimation-calculator"]
});
