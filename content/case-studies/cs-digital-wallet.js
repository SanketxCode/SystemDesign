SDH.addTopic({
  id: "cs-digital-wallet",
  track: "case-studies",
  kind: "case-study",
  title: "Design a Digital Wallet",
  subtitle: "Stored balances and instant transfers where money can never be created, destroyed or spent twice, even across shards.",
  level: 3,
  minutes: 55,
  importance: 2,
  tags: ["wallet", "ledger", "double-entry", "transfers", "saga", "tcc", "2pc", "event-sourcing", "idempotency", "reconciliation"],
  prereqs: ["transactions-acid", "idempotency-exactly-once", "distributed-transactions", "sharding-partitioning"],
  related: ["cs-payment-system", "saga-pattern", "event-sourcing", "cqrs", "outbox-pattern", "isolation-levels-mvcc", "resharding-hotspots", "security-fundamentals", "disaster-recovery", "cs-flash-sale"],
  summary: "A digital wallet holds user balances and moves money between them, from banks and back again. Its heart is an append-only double-entry ledger with derived balances. The hard parts are making a transfer atomic when sender and receiver live on different shards, preventing double spends and double application, handling hot accounts, and proving through reconciliation that the books match the bank.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "We are designing a wallet in the style of Paytm Wallet, PayPal balance or Venmo. Users add money from a card or bank account, hold a balance, send money to other users or pay merchants instantly, and withdraw to their bank. Operations staff, finance and regulators need to trace every unit of money." },
        { t: "p", text: "The system is small by web standards and unforgiving by correctness standards. A transfer must either fully happen (sender debited **and** receiver credited) or not happen at all. A user with 100 must not be able to spend 100 twice from two phones. A retry must not transfer twice. And the sum of all balances must equal the money the company actually holds on users' behalf. That last statement, the **reconciliation invariant**, is what separates a wallet design from an ordinary CRUD app." },
        { t: "callout", kind: "note", title: "Relation to payments", text: "Charging cards and handling PSP webhooks is covered in [[cs-payment-system]]. Here the focus is the internal money: balances, transfers, ledger, and the boundaries where money enters or leaves." }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Create a wallet, view balance and transaction history", "History is paginated"],
          ["Functional", "Top up from bank or card", "Via PSP, asynchronous"],
          ["Functional", "Transfer to another user or merchant", "Instant, atomic"],
          ["Functional", "Withdraw to a bank account", "Asynchronous payout with possible failure"],
          ["Functional", "Enforce KYC tiers and limits", "Per transaction, daily and monthly"],
          ["Functional", "Freeze accounts, reverse erroneous transfers (by new entries)", "Operations tooling"],
          ["Non-functional", "No money created or destroyed; no negative available balance", "Strict invariant"],
          ["Non-functional", "Exactly-once effect for every transfer request", "Idempotency"],
          ["Non-functional", "Full audit trail, immutable", "Regulatory"],
          ["Non-functional", "Transfer p99 under 500 ms; 99.99% availability", "Consistency beats availability on the money path"],
          ["Non-functional", "Scale to 50M wallets and about 1,000 transfers per second at peak", "See estimation"]
        ], caption: "Requirements." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Multi-currency conversion and cross-border transfers (we note the extension).",
          "Lending, interest, cashback engines.",
          "Card issuing and merchant settlement products.",
          "Fraud model internals."
        ] },
        { t: "h", text: "Clarifying questions" },
        { t: "list", ordered: false, items: [
          "Is balance allowed to go negative (credit)? (No.)",
          "Must a transfer be visible to both parties instantly? (The debit instantly; the credit within a second or two is acceptable.)",
          "Are there regulatory limits by KYC level? (Yes; model them as configurable rules.)",
          "Is the company holding funds in a separate bank account for users? (Yes; an escrow or nodal style account whose balance must cover user balances. Rules vary by jurisdiction.)",
          "Can transfers be reversed by the user? (No; only by an operator, or the receiver sends money back.)"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **50 million wallets**, **10 million daily active users**, **10 million money movements per day** (transfers, top-ups, withdrawals), peak **10x** average, **2 ledger entries** per movement (ignoring fees), **5 balance or history views** per active user per day, **200 B** per ledger entry, **1 KB** per transfer record." },
        { t: "calc", title: "Wallet: throughput, ledger growth, balance reads", lines: [
          { label: "Money movements per day", expr: "assumption", result: "1e7" },
          { label: "Average transfer rate", expr: "1e7 / 86,400", result: "~116 /s" },
          { label: "Peak transfer rate (10x)", expr: "116 x 10", result: "~1,160 /s" },
          { label: "Ledger entries per day", expr: "1e7 x 2", result: "2e7" },
          { label: "Ledger storage per day", expr: "2e7 x 200 B", result: "4e9 B = 4 GB" },
          { label: "Ledger storage per year", expr: "4 GB x 365", result: "~1.46 TB" },
          { label: "Transfer records per year", expr: "1e7 x 1 KB x 365", result: "~3.65 TB" },
          { label: "Balance and history reads per day", expr: "1e7 x 5", result: "5e7" },
          { label: "Average read QPS", expr: "5e7 / 86,400", result: "~580 /s" },
          { label: "Balance rows", expr: "5e7 wallets x 100 B", result: "5 GB (trivially cached and sharded)" },
          { label: "Max updates per second on one row", expr: "1 / 5 ms lock hold", result: "~200 /s" },
          { label: "Hot merchant receiving 20% of peak", expr: "1,160 x 0.2", result: "~232 /s (exceeds one row)" }
        ], note: "Assumptions: 50M wallets, 10M DAU, 10M movements/day, 10x peak, 2 entries each, 200 B entries, 1 KB transfer records, 5 reads per user per day, a transaction holding a row lock for about 5 ms including commit with a synchronous replica." },
        { t: "viz", id: "estimation-calculator", caption: "Even at 100M movements per day the average is under 1,200 per second. The limit is contention on individual accounts, not total throughput." },
        { t: "h", text: "What the numbers tell us" },
        { t: "list", ordered: false, items: [
          "**Aggregate load is modest** (about 1,200 transfers per second at peak). A few database shards are plenty.",
          "**A single hot account is the real limit.** With locks held for about 5 ms, one row supports about 200 updates per second; a popular merchant exceeds that.",
          "**Ledger growth is about 1.5 TB per year**, so partition by time and archive.",
          "**Reads are modest and cacheable for history**, but the balance shown to a user right after a transfer must be fresh (read your writes)."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "REST over HTTPS with strong authentication ([[authn-authz]]), step-up verification (PIN or biometric) for transfers, and mandatory idempotency keys on every money-moving call." },
        { t: "code", lang: "json", caption: "POST /v1/transfers   (Idempotency-Key: 0b7a...)", code: `{ "to_wallet_id": "w_9921", "amount_minor": 25000, "currency": "INR", "note": "Dinner" }

201 Created
{ "transfer_id": "tr_01HZ9", "state": "COMPLETED", "balance_after_minor": 175000 }

202 Accepted
{ "transfer_id": "tr_01HZ9", "state": "PROCESSING" }     // cross-shard in flight

422 Unprocessable
{ "error": "INSUFFICIENT_FUNDS", "available_minor": 12000 }

403 Forbidden
{ "error": "LIMIT_EXCEEDED", "limit": "DAILY_P2P", "remaining_minor": 0 }` },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["GET /v1/wallets/me", "Balance: available and held", "Read from primary after a write"],
          ["GET /v1/wallets/me/transactions?cursor=", "History", "Cursor by (created_at, id)"],
          ["POST /v1/topups", "Add money", "Returns PSP next action; credit on confirmation"],
          ["POST /v1/withdrawals", "Send to bank", "Holds funds; async result"],
          ["GET /v1/transfers/{id}", "Status", "For retries and polling"],
          ["POST /v1/admin/reversals", "Operator reversal", "Dual approval, new entries"]
        ], caption: "Endpoints." },
        { t: "p", text: "Semantics: amounts are integers in minor units with a currency. A retry with the same key returns the stored outcome, including a failure. The same key with a different body is `422 KEY_REUSE`. A timeout on the client side is resolved by repeating the request with the same key or by `GET /v1/transfers/{id}`. Errors are machine-readable and marked retryable or not ([[api-design-best-practices]])." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choices",
      blocks: [
        { t: "p", text: "Money needs ACID transactions, constraints and uniqueness, so use a relational database with synchronous replication ([[sql-vs-nosql]]). A wallet is an **account** in a ledger; its balance is a cache of its entries." },
        { t: "code", lang: "sql", caption: "Schema on each shard.", code: `CREATE TABLE accounts (
  account_id    BIGINT PRIMARY KEY,
  user_id       BIGINT,                 -- null for system accounts
  kind          VARCHAR(10) NOT NULL,   -- USER, TRANSIT, BANK, FEE, SUSPENSE
  currency      CHAR(3) NOT NULL,
  balance_minor BIGINT NOT NULL,        -- users: updated with entries; system accounts: last checkpoint
  held_minor    BIGINT NOT NULL DEFAULT 0,
  status        VARCHAR(10) NOT NULL,   -- ACTIVE, FROZEN
  version       BIGINT NOT NULL DEFAULT 0,
  CHECK (kind <> 'USER' OR (held_minor >= 0 AND balance_minor - held_minor >= 0))
);
CREATE TABLE transfers (
  transfer_id     CHAR(26) PRIMARY KEY,
  sender_account  BIGINT NOT NULL,
  receiver_account BIGINT NOT NULL,
  amount_minor    BIGINT NOT NULL CHECK (amount_minor > 0),
  state           VARCHAR(16) NOT NULL,
  idempotency_key VARCHAR(64) NOT NULL,
  request_hash    CHAR(64) NOT NULL,   -- same key with a different body is rejected
  created_at      TIMESTAMP NOT NULL,
  UNIQUE (sender_account, idempotency_key)
);
CREATE TABLE inbound_transfers (       -- receiver shard: exactly one decision per transfer
  transfer_id CHAR(26) PRIMARY KEY,
  receiver_account BIGINT NOT NULL,   -- moves with the account on resharding
  decision    VARCHAR(8) NOT NULL      -- CREDITED or REJECTED
);
CREATE TABLE entries (
  entry_id     BIGINT AUTO_INCREMENT PRIMARY KEY,
  transfer_id  CHAR(26) NOT NULL,
  leg          VARCHAR(16) NOT NULL,     -- DEBIT_SENDER, CREDIT_RECV, ...
  account_id   BIGINT NOT NULL,
  amount_minor BIGINT NOT NULL,          -- signed: credit positive, debit negative
  created_at   TIMESTAMP NOT NULL,
  UNIQUE (transfer_id, leg, account_id)  -- a leg can be applied only once
);
CREATE INDEX entries_by_account ON entries (account_id, entry_id);
CREATE TABLE outbox (event_id CHAR(26) PRIMARY KEY, payload JSON, published BOOLEAN);` },
        { t: "p", text: "Conventions: a user's wallet is a **liability** of the company, so a credit (positive) raises their balance and a debit (negative) lowers it. Every transaction's signed entries must sum to zero. For user accounts, `balance_minor` is a materialized sum maintained in the same transaction as the entries; a job verifies it against the entries. `held_minor` reserves funds for pending withdrawals and cross-shard work, so **available = balance - held**. The CHECK constraint makes a negative available balance impossible for user accounts. System accounts (transit, bank, fee) are touched by a large share of all movements, so they do **not** maintain `balance_minor` on the write path: they only receive appended entries, and their balance is summed from the last checkpoint. (Auto-increment ids can commit out of order, so a checkpoint must only cover entries old enough that no open transaction can still add one below it.) Otherwise one transit row per shard would become the hottest row in the system." },
        { t: "h", text: "Sharding" },
        { t: "p", text: "Shard by **account_id** (hash or directory): an account's balance, entries, transfers it sends and its idempotency records live together, so operations on one account are local transactions. The price is that a transfer between users on different shards is no longer a single transaction, which is the subject of deep-dive 1. Sharding by user region helps because people mostly pay nearby people, but it does not remove cross-shard transfers ([[sharding-partitioning]], [[resharding-hotspots]])." },
        { t: "h", text: "Read models" },
        { t: "p", text: "Transaction history, statements and search are served from a projection fed by the outbox, possibly in a different store ([[cqrs]]). The balance, however, is read from the account row on the primary immediately after a user's own transaction." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design",
      blocks: [
        { t: "h", text: "Version 1: one database" },
        { t: "p", text: "A wallet service over one primary database with a synchronous replica. A transfer is one transaction: debit, credit, two entries, commit. This is correct, simple, and good for a surprisingly long time. Start here, and say that you would." },
        { t: "h", text: "Version 2: shard the accounts" },
        { t: "list", ordered: true, items: [
          "Route requests by account id to shards. Same-shard transfers stay single transactions.",
          "Cross-shard transfers are orchestrated by a **transfer coordinator** with persisted state, idempotent steps and compensation.",
          "An **outbox** per shard publishes events to Kafka for history, notifications, limits analytics and reconciliation."
        ] },
        { t: "h", text: "Version 3: the edges of the system" },
        { t: "list", ordered: true, items: [
          "**Top-up** and **withdrawal** services integrate PSPs and banks, asynchronously.",
          "**Risk, KYC and limits** service called before money moves.",
          "**Reconciliation** jobs compare ledger totals, transit accounts and bank statements.",
          "Admin tooling for freezes and reversals with dual control."
        ] },
        { t: "diagram", caption: "Each shard is a self-consistent set of books. The coordinator and reconciliation span shards.", dir: "LR", nodes: [
          { id: "c", label: "App", kind: "client" },
          { id: "gw", label: "API gateway", kind: "gateway", sub: "auth, limits" },
          { id: "w", label: "Wallet service", kind: "service" },
          { id: "risk", label: "KYC / limits / risk", kind: "service" },
          { id: "co", label: "Transfer coordinator", kind: "service", sub: "saga state" },
          { id: "s1", label: "Shard A", kind: "db", sub: "accounts + ledger" },
          { id: "s2", label: "Shard B", kind: "db", sub: "accounts + ledger" },
          { id: "k", label: "Kafka", kind: "stream", sub: "outbox events" },
          { id: "h", label: "History + notify", kind: "worker" },
          { id: "psp", label: "PSP / bank", kind: "external" },
          { id: "rc", label: "Reconciliation", kind: "cron" }
        ], edges: [
          { from: "c", to: "gw" },
          { from: "gw", to: "w" },
          { from: "w", to: "risk", label: "check" },
          { from: "w", to: "s1", label: "local txn" },
          { from: "w", to: "co", label: "cross-shard" },
          { from: "co", to: "s1", label: "debit" },
          { from: "co", to: "s2", label: "credit" },
          { from: "s1", to: "k", dashed: true },
          { from: "s2", to: "k", dashed: true },
          { from: "k", to: "h", dashed: true },
          { from: "w", to: "psp", label: "top-up / payout" },
          { from: "rc", to: "s1", label: "verify" },
          { from: "rc", to: "psp", label: "statements" }
        ] },
        { t: "h", text: "Core flow 1: same-shard transfer" },
        { t: "sequence", caption: "One transaction, one commit.", actors: [{ id: "c", label: "Client" }, { id: "w", label: "Wallet service" }, { id: "r", label: "Risk/limits" }, { id: "d", label: "Shard" }, { id: "k", label: "Outbox/Kafka" }], steps: [
          { from: "c", to: "w", text: "POST /transfers (Idempotency-Key)" },
          { from: "w", to: "r", text: "check KYC, limits, fraud", note: "bounded latency; limits re-checked atomically in step 5" },
          { from: "w", to: "d", text: "BEGIN; insert transfer (unique key)" },
          { from: "w", to: "d", text: "update rows in account_id order: debit if available >= amt, credit receiver", note: "check affected rows" },
          { from: "w", to: "d", text: "insert 2 entries + outbox; update limit counters; COMMIT" },
          { from: "w", to: "c", text: "201 COMPLETED with balance", dashed: true },
          { from: "d", to: "k", text: "publish TransferCompleted", dashed: true, note: "history, push notification" }
        ] },
        { t: "p", text: "Narration. The unique key on (sender, idempotency key) makes a retry return the original result. Updating accounts in a fixed order (lowest account id first) prevents two opposite transfers (A to B and B to A) from deadlocking. The debit is conditional on available funds, so two simultaneous spends from two devices serialize on the row and the second fails if funds ran out. On that failure, do not simply roll everything back: commit the transfer row as FAILED with no balance change or entries (roll back to a savepoint taken after the insert), so a retry with the same key gets the same answer." },
        { t: "h", text: "Core flow 2: top-up and withdrawal" },
        { t: "sequence", caption: "Money crossing the boundary is asynchronous, so funds are held until the outcome is known.", actors: [{ id: "c", label: "Client" }, { id: "w", label: "Wallet" }, { id: "d", label: "Shard" }, { id: "p", label: "PSP / bank" }], steps: [
          { from: "c", to: "w", text: "POST /topups" },
          { from: "w", to: "p", text: "create payment (key = topup_id)" },
          { from: "p", to: "w", text: "webhook: success", dashed: true, note: "dedupe by event id AND by topup state: two events can describe one payment" },
          { from: "w", to: "d", text: "TX: entries Dr psp_receivable, Cr user; balance += amt" },
          { from: "c", to: "w", text: "POST /withdrawals" },
          { from: "w", to: "d", text: "TX: held += amt (only if available >= amt)" },
          { from: "w", to: "p", text: "initiate payout (key = withdrawal_id)" },
          { from: "p", to: "w", text: "success, failure or unknown", dashed: true },
          { from: "w", to: "d", text: "success: held -= amt, balance -= amt, entries; failure: held -= amt", note: "apply only while the withdrawal is still PENDING, so a repeated result cannot release or debit twice; unknown: stay pending and query" }
        ] },
        { t: "p", text: "Narration. A top-up credits the wallet only after the provider confirms; crediting on request would let users spend money they never paid. A withdrawal first holds funds so they cannot be spent while the bank processes, then finalizes or releases. If the payout outcome is unknown, do neither: query and wait, because releasing could let the user spend money that is also leaving the bank ([[cs-payment-system]] on unknown outcomes)." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: transfers across shards",
      blocks: [
        { t: "p", text: "Sender on shard A and receiver on shard B. No single database transaction covers both, yet money must not vanish or double. Three families of answer." },
        { t: "compare", title: "Cross-shard transfer options", items: [
          { name: "Two-phase commit (2PC) across shards", pros: ["Atomic commit; isolation can be preserved", "Built into some databases (XA, distributed SQL)"], cons: ["Locks held until the decision; a coordinator failure can block participants", "Latency of extra round trips, reduced availability"], useWhen: "A distributed SQL database that manages it internally (with consensus replicating the participants)." },
          { name: "TCC (try, confirm, cancel)", pros: ["Business-level reservation: try holds funds, confirm moves them, cancel releases", "No long database locks"], cons: ["Every participant implements three idempotent operations plus empty-cancel and hanging-try edge cases"], useWhen: "When reservation semantics are natural and both sides must agree before anything visible happens." },
          { name: "Saga with persisted state: debit, then credit, compensate on failure", pros: ["Simple local transactions, highly available, easy to resume", "No blocking"], cons: ["Intermediate state is visible (sender debited, receiver not yet)", "Compensation must be defined"], useWhen: "Our default for wallet transfers." }
        ] },
        { t: "viz", id: "two-phase-commit", caption: "Watch the participants wait in the prepared state when the coordinator fails. That blocking window is why a high-volume wallet avoids hand-rolled 2PC." },
        { t: "h", text: "Making the saga safe" },
        { t: "p", text: "The trick that keeps books balanced at every instant is a **transit account** on each shard. Money in flight is not lost; it is sitting in an account." },
        { t: "steps", title: "Cross-shard transfer of 250 from A (shard 1) to B (shard 2)", items: [
          { title: "1. Debit on shard 1 (local transaction)", text: "Insert transfer (state DEBITED) with its idempotency key. Debit wallet A by 250 if available, credit shard 1's TRANSIT account by 250. Entries sum to zero. Write an outbox row." },
          { title: "2. Credit on shard 2 (local transaction)", text: "Consumer receives the event. In one transaction, insert the `inbound_transfers` row (decision CREDITED), append entries debiting shard 2's TRANSIT by 250 and crediting wallet B by 250, and update B's balance. A duplicate delivery hits the primary key and is answered with the recorded decision. Emit an ack event." },
          { title: "3. Complete", text: "The coordinator marks the transfer COMPLETED on shard 1 and notifies both users." },
          { title: "4. Failure: B cannot be credited", text: "Frozen or closed account: shard 2 records decision REJECTED under the same primary key, so a later redelivery can never credit a transfer that was already refused, and emits it. Shard 1 runs the compensation in one transaction, under its own leg names so it can apply only once: debit its TRANSIT by 250, credit wallet A by 250, give back the used daily limit, set state REVERSED." },
          { title: "5. Recovery", text: "A sweeper finds transfers in DEBITED older than a threshold and re-publishes the credit request. Because step 2 is idempotent, re-driving is always safe." }
        ] },
        { t: "p", text: "Each shard's ledger balances on its own at all times. Across shards, the transit accounts net to zero once everything completes (one shard's transit keeps a positive balance and another's a negative one, so only the sum matters, and under live traffic it also includes money still in flight). That gives a cheap, powerful reconciliation check: match transit entries by transfer_id across shards, and any transfer whose transit legs still do not cancel after a few minutes is stuck ([[saga-pattern]], [[outbox-pattern]])." },
        { t: "viz", id: "saga-flow", caption: "Trace the forward and compensating steps and note that compensation is a new transaction, never an erase." },
        { t: "h", text: "Which should you choose?" },
        { t: "list", ordered: false, items: [
          "**Never compensate a credit that the receiver may already have spent.** Order the steps so the risky part (debit, which can fail for insufficient funds) comes first and the credit, which should rarely fail, comes last. Pre-check the receiver's status before debiting to make compensation rare.",
          "**Define isolation expectations:** the sender sees the money gone immediately and the status as processing; the receiver sees it when credited. This is acceptable for money because nobody can spend the in-transit amount.",
          "**Use 2PC only if the database provides it transparently** (Spanner, CockroachDB). Those give serializable cross-shard transactions at higher latency and are a legitimate answer: state the trade-off ([[distributed-transactions]])."
        ] }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: correctness, hot accounts, event sourcing",
      blocks: [
        { t: "h", text: "No double spend, no double apply" },
        { t: "list", ordered: false, items: [
          "**Double spend:** the debit is a conditional update (`SET balance_minor = balance_minor - :amt WHERE account_id = :a AND status = 'ACTIVE' AND balance_minor - held_minor >= :amt`) or a `SELECT ... FOR UPDATE` then update. Either way the row serializes concurrent spends ([[isolation-levels-mvcc]]). Read-then-write without locking allows lost updates.",
          "**Double apply:** unique idempotency key per sender for the request, unique (transfer_id, leg, account) for each ledger leg, unique event id for consumed messages ([[idempotency-exactly-once]]).",
          "**Deadlocks:** lock accounts in ascending id order; retry on serialization or deadlock errors with backoff.",
          "**Limits atomicity:** daily counters live on the sender's shard and are updated in the same transaction as the debit, so two concurrent transfers cannot both slip under a limit."
        ] },
        { t: "h", text: "Hot accounts" },
        { t: "p", text: "A large merchant or a campaign account receives hundreds of credits a second, but a single row allows about 200 updates a second when each transaction holds it about 5 ms." },
        { t: "compare", title: "Handling a hot receiving account", items: [
          { name: "Sub-accounts (sharded balance)", pros: ["N rows (for example 32) each take a share of credits; balance is their sum", "Simple and keeps synchronous semantics"], cons: ["Debits from the merchant need care: draw from several sub-accounts or first consolidate", "Statement queries fan out"], useWhen: "Default for hot credit accounts." },
          { name: "Append-only entries, balance computed asynchronously", pros: ["Inserts do not contend on one row", "High throughput"], cons: ["Balance lags; cannot gate debits on it safely"], useWhen: "Merchant receiving accounts whose payouts are batched." },
          { name: "Batch credits through a queue (apply in groups every 100 ms)", pros: ["One update for hundreds of credits"], cons: ["Added latency and careful idempotency for batches"], useWhen: "Extreme bursts such as a sale." }
        ] },
        { t: "h", text: "Event sourcing the ledger as an alternative" },
        { t: "p", text: "Instead of treating balances as state updated in place, treat the stream of events (`MoneyDeposited`, `TransferDebited`, `TransferCredited`) as the only truth and derive balances by folding them ([[event-sourcing]]). Commands are validated against the current aggregate (one account) and appended with an expected version: two concurrent appends with the same expected version conflict, giving optimistic concurrency." },
        { t: "list", ordered: false, items: [
          "**Snapshots:** replaying years of events per request is too slow. Store a snapshot (balance, held, version) every N events (say 100) and load snapshot plus later events.",
          "**Benefits:** perfect audit, time travel, rebuildable read models.",
          "**Costs:** event schema evolution, eventual read models, a harder mental model, and cross-account transfers still need a saga because one stream cannot hold two accounts.",
          "**Recommendation:** a double-entry ledger table is already an append-only event log for money. Use full event sourcing only if the team needs it elsewhere."
        ] },
        { t: "h", text: "Reconciliation and auditability" },
        { t: "steps", title: "Checks that run continuously", items: [
          { title: "Internal", text: "Every transfer's entries sum to zero; each account balance equals its last checkpoint plus the entries since; each transfer's transit legs, matched across shards, cancel out after a grace period." },
          { title: "Company-level", text: "Total user liability (all user balances) must be covered by the funds held in the designated bank accounts plus receivables still settling from providers. This can be a legal requirement: India's RBI rules, for example, make non-bank prepaid instrument issuers keep at least the outstanding balance (plus merchant payments due) in escrow at the end of each day." },
          { title: "External", text: "Match top-ups and withdrawals against PSP and bank statements daily; classify mismatches and repair through new entries with reasons (never editing history)." },
          { title: "Tamper evidence", text: "Restrict UPDATE and DELETE on entries, ship them to write-once object storage, and optionally chain hashes over batches so alteration is detectable." }
        ] },
        { t: "h", text: "Limits, KYC and risk hooks" },
        { t: "p", text: "Limits are data, not code: a table of rules by KYC tier (per transaction, daily, monthly, maximum balance). The limits service supplies the rule; the enforcement counter is updated inside the debit transaction. KYC state changes through its own workflow and gates features. Fraud scoring runs before the transaction with a strict time budget; flagged transfers go to review and hold funds instead of failing silently. Freezing an account is a status that every money path checks inside its transaction." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling and bottlenecks",
      blocks: [
        { t: "table", head: ["Pressure", "What breaks", "Mitigation"], rows: [
          ["10x transfers (11,600/s peak)", "Shard commit throughput", "Add shards with a directory, batch commits, keep transactions short"],
          ["Hot account", "Row lock queue", "Sub-accounts or batched credits"],
          ["Cross-shard backlog", "Delayed credits", "Scale consumers per shard partition, alert on the age of unmatched transit legs"],
          ["Ledger size", "Slow history and backups", "Time partitions, archive, snapshots of balances"],
          ["Shard failover", "Lost recent writes if async", "Synchronous replication (quorum) before acknowledging money moves"],
          ["Region loss", "Availability and possible data loss", "Multi-AZ synchronous; cross-region asynchronous with documented RPO, or consensus-based database ([[disaster-recovery]])"],
          ["PSP or bank outage", "Top-ups and withdrawals stall", "Queue and show pending; P2P continues unaffected"]
        ], caption: "Bottlenecks." },
        { t: "h", text: "Consistency choices" },
        { t: "p", text: "Balances and ledger writes are strongly consistent within a shard and acknowledged only after a synchronous replica persists them. History and notifications are eventual. During a network partition that isolates a shard's primary, refuse writes rather than allow divergence: this is the CP side of [[cap-theorem]], and it is correct for money." },
        { t: "h", text: "Resharding money safely" },
        { t: "p", text: "Move accounts with a short per-account freeze: stop writes, drain its in-flight transfers, copy balance, entries, idempotency records and inbound_transfers decisions (losing a REJECTED row would let a redelivery credit a refused transfer), verify sums, flip the directory entry, resume. Do it account by account so no large window of downtime exists." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives",
      blocks: [
        { t: "table", head: ["Decision", "Chosen", "Alternative", "Why not"], rows: [
          ["Store", "Relational, sharded", "NoSQL with app-level atomicity", "Rebuilding transactions invites money bugs"],
          ["Balance", "Materialized with ledger", "Compute on read", "Too slow for hot accounts"],
          ["Cross-shard", "Saga with transit accounts", "2PC", "Blocking and lower availability; fine if the database offers it natively"],
          ["Credit timing", "Asynchronous for cross-shard", "Synchronous for all", "Couples latency and availability of two shards"],
          ["History", "Projected read model", "Query ledger directly", "Heavy reads on the money database"],
          ["Ledger databases", "General RDBMS", "Purpose-built (for example TigerBeetle)", "Worth it when ledger throughput or contention dominates; an extra system to operate"]
        ], caption: "Choices." },
        { t: "h", text: "Single database or not" },
        { t: "p", text: "Say honestly that about 1,200 transfers per second fits a well-provisioned single primary for many products. Sharding adds the hardest problem in this design. Shard when data size, write contention or blast radius demand it, and by then design the transfer protocol first." }
      ]
    },
    {
      id: "followups",
      title: "Follow-up questions",
      blocks: [
        { t: "h", text: "The client times out on a transfer. Did it happen?" },
        { t: "p", text: "Ask again with the same idempotency key or query by transfer id. The server returns the stored state: completed, processing or failed. The client must never create a new key for a retry." },
        { t: "h", text: "What if the credit step keeps failing forever?" },
        { t: "p", text: "Retry with backoff, then alert. If the receiver is definitively unable to receive (closed account), compensate. If the shard is down, keep the transfer pending: the money is safe in the transit account and visible there. Do not compensate on a mere timeout, because the credit may have happened; first confirm." },
        { t: "h", text: "How would you reverse a fraudulent transfer?" },
        { t: "p", text: "Create a new reversal transfer linked to the original, with dual approval. If the receiver already spent the funds, their balance may not cover it: record a receivable or suspense entry and pursue it, never force the user balance negative." },
        { t: "h", text: "How do you show history quickly for a user with 100,000 transactions?" },
        { t: "p", text: "Cursor pagination over (account_id, entry_id), a read replica or projected store, and monthly statement snapshots. Offsets would be too slow ([[indexing]])." },
        { t: "h", text: "Can the balance be cached?" },
        { t: "p", text: "For display, briefly, with invalidation on transfer events; never for deciding whether a debit is allowed. The authoritative check is the conditional update on the primary." },
        { t: "h", text: "How would you add multiple currencies?" },
        { t: "p", text: "One account per currency per user; transfers within a currency as before; conversion is two ledger transactions through FX accounts so each currency balances to zero, with the rate and quote stored." },
        { t: "h", text: "How do you test the invariants?" },
        { t: "p", text: "Property-based tests and chaos experiments: run thousands of random transfers with injected crashes, duplicated messages and failovers, then assert sums are zero, no negative available balance, and every idempotency key maps to one transfer ([[chaos-engineering]])." }
      ]
    },
    {
      id: "sde2-bar",
      title: "The SDE-2 bar",
      blocks: [
        { t: "table", head: ["Area", "Adequate", "Strong"], rows: [
          ["Model", "Balance column", "Append-only double-entry with derived balance, available versus held"],
          ["Atomicity", "Use a transaction", "Conditional debit, ordered locking, idempotency, then handles cross-shard with a saga and transit accounts"],
          ["Distributed", "Says 2PC", "Compares 2PC, TCC and saga; justifies; handles compensation, stuck state and recovery"],
          ["Edges", "Calls a bank API", "Holds for withdrawals, credit only on confirmation, unknown outcomes"],
          ["Scale", "Sharding", "Hot account analysis with numbers and sub-accounts"],
          ["Trust", "Logs", "Reconciliation invariants, immutability, limits enforced atomically"]
        ], caption: "Strong versus adequate." },
        { t: "h", text: "Red flags" },
        { t: "list", ordered: false, items: [
          "Floating point amounts.",
          "Read balance, check, then write without a lock or condition.",
          "Debit and credit on different shards with no recovery path.",
          "Crediting a top-up before confirmation.",
          "Releasing a withdrawal hold on a timeout.",
          "Editing or deleting ledger rows.",
          "No reconciliation."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second version", text: "Double-entry ledger on relational shards keyed by account; balance and held amounts materialized and constrained. Same-shard transfers are one transaction with ordered locks and a conditional debit; cross-shard transfers are a persisted saga through per-shard transit accounts with idempotent legs and compensation. Idempotency keys everywhere, outbox for events, holds for payouts, sub-accounts for hot wallets, and continuous reconciliation against bank and PSP." }
      ]
    }
  ],
  takeaways: [
    "Money lives in an append-only double-entry ledger; balances are materialized views of entries, updated in the same transaction.",
    "Prevent double spending with a conditional debit or row lock, and double application with unique keys on requests, ledger legs and events.",
    "Keep a transfer in one local transaction when possible; across shards use a saga with persisted state and transit accounts so every shard's books always balance.",
    "2PC is viable when the database provides it; hand-rolled 2PC risks blocking.",
    "A single row supports only about 200 updates per second with 5 ms lock holds; split hot accounts into sub-accounts or batch credits.",
    "Credit top-ups only after confirmation, hold funds for withdrawals, and never act on an unknown outcome.",
    "Reconcile internally and externally, and fix errors with new entries."
  ],
  interviewQuestions: [
    { q: "Design a digital wallet with transfers between users.", level: "SDE-2", hint: "Ledger first, then atomicity and sharding.", answer: ["Double-entry ledger with derived balance; idempotency keys; conditional debit.", "Shard by account; same-shard single transaction; cross-shard saga with transit accounts.", "Top-up and withdrawal with holds; reconciliation; limits."] },
    { q: "Sender and receiver are on different shards. How do you stay consistent?", level: "SDE-2", hint: "Compare 2PC, TCC, saga.", answer: ["Debit sender into transit (local txn) with outbox; idempotent credit on receiver from transit.", "Compensate if credit is impossible; sweeper re-drives stuck transfers.", "2PC is atomic but blocking; TCC needs three idempotent operations."] },
    { q: "How do you prevent double spending from two devices?", level: "SDE-2", hint: "Where does serialization happen?", answer: ["The account row: conditional update on available funds or SELECT FOR UPDATE.", "Constraint preventing negative available balance.", "Ordered locking to avoid deadlocks; retries."] },
    { q: "A merchant wallet receives thousands of payments a second. What breaks?", level: "SDE-2", hint: "Row lock arithmetic.", answer: ["One balance row serializes updates (about 200/s at 5 ms).", "Split into sub-accounts and sum, or batch credits.", "Handle debits by consolidating."] },
    { q: "Would you use event sourcing here?", level: "SDE-2", hint: "What does the ledger already give you?", answer: ["Ledger is already an append-only log with audit value.", "Event sourcing adds snapshots, versioned appends and projections.", "Cross-account transfers still need a saga; choose by team maturity."] }
  ],
  quiz: [
    { q: "A user with balance 100 sends 80 from two phones at the same moment. Code reads the balance, checks it, then writes balance - 80. What can happen?", options: ["Only one transfer succeeds automatically", "The database rejects the second read", "Both checks pass on the old value, so 160 is sent from a balance of 100", "Nothing, reads lock rows"], answer: 2, explain: "A plain read does not lock. Use a conditional update or SELECT FOR UPDATE so the check and write happen atomically, plus a CHECK constraint." },
    { q: "Shard 1 debits A, then the service crashes before crediting B on shard 2. What recovers this?", options: ["The user contacts support", "A sweeper or outbox consumer re-drives the idempotent credit; the money is sitting in the transit account", "The debit auto-rolls back", "2PC on the next request"], answer: 1, explain: "The transfer state and outbox are durable. Re-driving is safe because the credit leg has a unique key." },
    { q: "Why is a transit account useful?", options: ["It keeps each shard's books balanced while money is in flight and makes stuck transfers visible", "It speeds reads", "It hides transfers from users", "It replaces idempotency"], answer: 0, explain: "Entries always sum to zero on each shard, and a transfer whose transit legs have not cancelled across shards after a grace period signals a problem." },
    { q: "A withdrawal payout request to the bank times out. What should happen to the held funds?", options: ["Release them immediately", "Debit twice to be safe", "Cancel the wallet", "Keep them held and query the bank until the status is known"], answer: 3, explain: "Unknown is not failure. Releasing may let the user spend money that is also being sent to the bank." },
    { q: "A campaign account receives 1,000 credits per second and each transaction holds its row lock for 5 ms. What is the limit and fix?", options: ["No limit", "1,000/s; add RAM", "About 200/s on one row; split into sub-accounts or batch credits", "2,000/s; add an index"], answer: 2, explain: "Serialized updates on one row are bounded by the inverse of hold time. Parallel rows or batching reduce contention." },
    { q: "Finance finds total user balances exceed money in the bank and receivables. What is the right first response?", options: ["Edit balances to match", "Delete recent entries", "Ignore small differences", "Investigate using reconciliation and ledger history, then correct with new, approved entries"], answer: 3, explain: "The ledger is evidence; mutating it destroys the audit trail. Differences are classified and repaired with documented entries." },
    { q: "Two transfers A to B and B to A run at once and each locks its sender first. What risk and fix?", options: ["Deadlock; lock accounts in a consistent order such as ascending id", "Double spend; add cache", "No risk", "Lost update; use async replication"], answer: 0, explain: "Each holds one lock and waits for the other. A global ordering removes the cycle; retry any detected deadlock." }
  ],
  flashcards: [
    { front: "What is the invariant of double entry?", back: "Signed entries of each transaction sum to zero; balances equal the sum of entries." },
    { front: "Available balance?", back: "balance minus held; held covers pending withdrawals and in-flight work." },
    { front: "How do you make a debit safe?", back: "Conditional UPDATE on available funds (or SELECT FOR UPDATE), plus a CHECK constraint." },
    { front: "How are cross-shard transfers done?", back: "Persisted saga: debit into transit on the sender shard, idempotent credit on the receiver shard, compensate if credit impossible." },
    { front: "TCC stands for?", back: "Try (reserve), Confirm (apply), Cancel (release); each operation must be idempotent." },
    { front: "Why not 2PC by hand?", back: "Participants block holding locks if the coordinator fails; availability and latency suffer." },
    { front: "Hot account remedy?", back: "Sub-accounts summed for balance, or batched credits." },
    { front: "What is a snapshot in event sourcing?", back: "Saved state at version N so only later events need replaying." },
    { front: "When is a top-up credited?", back: "Only after the provider confirms, applied idempotently by event id." },
    { front: "How are mistakes fixed in a ledger?", back: "With new reversing entries, approved and linked; never by editing history." }
  ],
  resources: [
    { title: "Pat Helland: Life beyond Distributed Transactions", url: "https://www.ics.uci.edu/~cs223/papers/cidr07p15.pdf", type: "paper", author: "Pat Helland", why: "The classic argument for entity-scoped transactions plus messaging, exactly the pattern used here.", free: true },
    { title: "TigerBeetle: Debit and credit concepts", url: "https://docs.tigerbeetle.com/concepts/debit-credit/", type: "docs", author: "TigerBeetle", why: "A clear explanation of double entry and a purpose-built ledger design.", free: true },
    { title: "Square: Books, an immutable double-entry accounting service", url: "https://developer.squareup.com/blog/books-an-immutable-double-entry-accounting-database-service/", type: "article", author: "Square", why: "A production ledger design with immutability.", free: true },
    { title: "Martin Fowler: Event Sourcing", url: "https://martinfowler.com/eaaDev/EventSourcing.html", type: "article", author: "Martin Fowler", why: "The pattern behind the event-sourced alternative and snapshots.", free: true },
    { title: "microservices.io: Saga pattern", url: "https://microservices.io/patterns/data/saga.html", type: "article", author: "Chris Richardson", why: "Orchestration and compensation for cross-shard work.", free: true }
  ],
  viz: ["two-phase-commit", "saga-flow", "estimation-calculator"],
  checked: "2026-12-13",
  sources: [
    { title: "PostgreSQL: Explicit locking", url: "https://www.postgresql.org/docs/current/explicit-locking.html", supports: "FOR UPDATE row locks, deadlocks, consistent lock order and retry" },
    { title: "Stripe: Receive events with webhooks", url: "https://docs.stripe.com/webhooks", supports: "Duplicate deliveries, two events for one object, no ordering guarantee" },
    { title: "RBI: Master Directions on Prepaid Payment Instruments", url: "https://www.rbi.org.in/Scripts/BS_ViewMasDirections.aspx?id=12156", supports: "Non-bank issuers must hold outstanding balances in escrow" },
    { title: "TigerBeetle: Debit/Credit", url: "https://docs.tigerbeetle.com/concepts/debit-credit/", supports: "Double-entry invariant: every debit has an equal credit" },
    { title: "microservices.io: Saga pattern", url: "https://microservices.io/patterns/data/saga.html", supports: "Compensating transactions, orchestration and lack of isolation" },
    { title: "CockroachDB: Transaction layer", url: "https://docs.cockroachlabs.com/docs/stable/architecture/transaction-layer", supports: "Serializable transactions across ranges" },
    { title: "Google Spanner: TrueTime and external consistency", url: "https://docs.cloud.google.com/spanner/docs/true-time-external-consistency", supports: "Externally consistent transactions across servers, with commit wait" }
  ]
});
