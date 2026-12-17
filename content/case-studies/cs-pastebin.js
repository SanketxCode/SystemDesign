SDH.addTopic({
  id: "cs-pastebin",
  track: "case-studies",
  kind: "case-study",
  title: "Design Pastebin",
  subtitle: "Store text blobs behind unguessable links: object storage for the bytes, a small database for the facts, a CDN for the crowd.",
  level: 1,
  minutes: 40,
  importance: 2,
  tags: ["pastebin", "object-storage", "cdn", "expiry", "metadata", "abuse", "read-heavy"],
  prereqs: ["object-storage", "caching-fundamentals", "cs-url-shortener"],
  related: ["cdn", "cache-strategies", "sql-vs-nosql", "id-generation", "rate-limiting-algorithms", "security-fundamentals", "cs-dropbox", "cs-notification-system"],
  summary: "Pastebin lets anyone upload a block of text and share it by a short link, optionally with an expiry and a visibility level. The design separates large immutable content (object storage behind a CDN) from small mutable metadata (a key-value or relational store), uses random unguessable ids, and spends its hard thinking on expiry cleanup and abuse rather than on throughput.",
  sections: [
    {
      id: "problem",
      title: "The problem",
      blocks: [
        { t: "p", text: "Developers paste stack traces, config files and code snippets into a text box and get back a link such as `https://paste.io/Xk29fQpa7B`. The link can be shared in chat or a bug report; the recipient sees the text, usually syntax highlighted. Pastes may expire after ten minutes, a day or never, and can be public (listed), unlisted (anyone with the link) or private (owner only)." },
        { t: "p", text: "It looks like [[cs-url-shortener]] with a bigger value, and the two share the id and read-path ideas. The differences are what make it a separate interview question. The value is **kilobytes to megabytes, not 200 bytes**, so it does not belong in the same store as the metadata. Content is **immutable once written**, which makes caching almost free. And the biggest real-world problem is not scale but **abuse**: pastebin-style sites are routinely used to leak credentials, host malware and spam links, and a design that ignores this is incomplete." },
        { t: "callout", kind: "interview", title: "The one-line framing", text: "Say: 'Bytes go to object storage, facts go to a database, the browser talks to a CDN. Paste content is immutable so the read path is easy; expiry and abuse are where I will spend the depth.'" }
      ]
    },
    {
      id: "requirements",
      title: "Requirements and scope",
      blocks: [
        { t: "table", head: ["Type", "Requirement", "Notes"], rows: [
          ["Functional", "Create a paste from text (and optional title, syntax language)", "Anonymous creation allowed with tighter limits; logged-in users get higher limits."],
          ["Functional", "Fetch a paste by id, rendered or as raw text", "`/Xk29fQpa7B` for the page, the same id on a separate content domain for plain text."],
          ["Functional", "Expiry", "Options: burn after read (optional), 10 min, 1 hour, 1 day, 1 week, 1 month, never. Expired pastes return 410."],
          ["Functional", "Visibility: public, unlisted, private", "Private requires authentication of the owner."],
          ["Functional", "Delete by owner; takedown by abuse team", "Must propagate through caches."],
          ["Functional", "Size limit", "Anonymous 512 KB, registered 10 MB. Enforced in the gateway and again at storage."],
          ["Non-functional", "Read availability 99.9%+; reads p99 under 200 ms (CDN hit under 50 ms)", "Pastes are linked in tickets and chat; a 5xx breaks workflows."],
          ["Non-functional", "Durability: no loss of an acknowledged paste before its expiry", "Object storage at 11 nines (assumption: S3-class) is more than adequate."],
          ["Non-functional", "Unguessable ids for unlisted pastes", "The link is the access control, so it must resist brute force."],
          ["Non-functional", "Read-heavy: about 10 reads per write", "Fixed in estimation."]
        ], caption: "Requirements. The two non-obvious rows are 'unguessable' (a security property) and 'burn after read' (a consistency problem)." },
        { t: "h", text: "Out of scope" },
        { t: "list", ordered: false, items: [
          "Editing a paste in place. Pastes are immutable; 'edit' creates a new paste (a fork) with a new id. This single decision removes cache invalidation and concurrency control from the design.",
          "Collaborative editing, comments, and version history (see [[cs-google-docs]] for a design that needs them).",
          "Full-text search across pastes and a public 'trending' feed. A recent-public-pastes list is a simple indexed query; search is a follow-up.",
          "Binary file hosting. We store UTF-8 text; a binary upload product is [[cs-dropbox]] territory."
        ] },
        { t: "h", text: "Clarifying questions to ask" },
        { t: "list", ordered: true, items: [
          "Daily new pastes and read ratio? Typical and maximum paste size? (Estimation inputs.)",
          "Is 'private' needed, which forces authentication on reads and defeats public CDN caching for those pastes?",
          "Must expiry be exact to the second, or is 'within a few minutes after expiry' acceptable for deletion while reads are blocked immediately? (Separates read-time enforcement from storage cleanup.)",
          "Is 'burn after read' required? (Needs an atomic read-and-delete.)",
          "How should we handle abusive content: automated scanning, user reports, legal takedown?",
          "Do we need syntax highlighting server-side or is client-side acceptable?"
        ] }
      ]
    },
    {
      id: "estimation",
      title: "Back-of-envelope estimation",
      blocks: [
        { t: "p", text: "Assumptions: **2 million new pastes per day**, **10 reads per paste** on average (20 million reads per day), **average paste size 10 KB** (the median is far smaller, a few KB, but a long tail of large logs pulls the mean up), **200 bytes of metadata** per paste, retention of **5 years** for the pastes that never expire (a conservative upper bound: most expire), peak factor **3x**. Ids are 10 base62 characters." },
        { t: "calc", title: "Pastebin: QPS, storage, bandwidth, cache, id space", lines: [
          { label: "New pastes per day", expr: "assumption", result: "2e6" },
          { label: "Average write QPS", expr: "2e6 / 86,400", result: "~23 /s" },
          { label: "Peak write QPS (3x)", expr: "23 x 3", result: "~70 /s" },
          { label: "Reads per day (10:1)", expr: "2e6 x 10", result: "2e7" },
          { label: "Average read QPS", expr: "2e7 / 86,400", result: "~231 /s" },
          { label: "Peak read QPS (3x)", expr: "231 x 3", result: "~700 /s" },
          { label: "Content storage per day", expr: "2e6 x 10 KB", result: "20 GB/day" },
          { label: "Content per year", expr: "20 GB x 365", result: "7.3 TB/year" },
          { label: "Content over 5 years (nothing expires)", expr: "7.3 TB x 5", result: "36.5 TB" },
          { label: "Pastes over 5 years", expr: "2e6 x 365 x 5", result: "3.65e9" },
          { label: "Metadata over 5 years", expr: "3.65e9 x 200 B", result: "730 GB (~0.73 TB)" },
          { label: "Egress, average (pre-CDN)", expr: "231 x 10 KB", result: "2.3 MB/s = ~18 Mbps" },
          { label: "Egress, peak (pre-CDN)", expr: "700 x 10 KB", result: "7 MB/s = ~56 Mbps" },
          { label: "Cache: hot 20% of a day's reads", expr: "2e7 x 0.2 = 4e6 pastes x 10 KB", result: "~40 GB (an upper bound; distinct pastes read per day are fewer than reads)" },
          { label: "Id space, 10 base62 chars", expr: "62^10", result: "8.39e17 (about 59.5 bits)" },
          { label: "Fraction of id space used after 5 years", expr: "3.65e9 / 8.39e17", result: "~4.4e-9" }
        ], note: "Content dominates storage by 50:1 over metadata (36.5 TB vs 0.73 TB), which is the quantitative reason to keep them in different systems. The 4.4e-9 figure is also the probability that a single random guess hits a valid paste and the probability a freshly generated id collides with an existing one." },
        { t: "h", text: "Design consequences" },
        { t: "list", ordered: false, items: [
          "**Traffic is tiny, bytes are not.** 700 peak reads per second is a single-digit number of servers. 36.5 TB of text is a storage problem, which object storage solves cheaply ([[object-storage]]). Do not put 36 TB into a relational database.",
          "**Metadata is small enough for one modest database cluster** (730 GB with replicas), but we still shard or use a managed key-value store for availability, not capacity.",
          "**A CDN pays off because content is immutable.** With a 90% hit ratio at the edge, origin reads drop from 700 to 70 per second at peak.",
          "**Random 10-character ids make collisions and guessing negligible** (4.4e-9). Unlike [[cs-url-shortener]], with a space this sparse we do not need leased counter ranges; a CSPRNG plus a conditional insert is simplest and also hides creation order.",
          "**Most pastes expire**, so storage actually in use is a fraction of 36.5 TB; the cleanup pipeline is what keeps it that way, and its throughput (millions of deletes per day) is the real write-side load to plan for: 2e6 deletes/day is 23 per second, small but it must never fall behind."
        ] }
      ]
    },
    {
      id: "api",
      title: "API design",
      blocks: [
        { t: "p", text: "REST over HTTPS ([[rest-api-design]], [[api-design-best-practices]]). Paste content is sent as JSON for simplicity up to the size limit; for large pastes, clients may request a presigned upload URL and send the body straight to object storage." },
        { t: "h", text: "Create" },
        { t: "code", lang: "text", code: "POST /v1/pastes\nAuthorization: Bearer <token>        (optional; anonymous allowed)\nIdempotency-Key: 5f0c2d7e-9a21-4f6b-8d3a-2b1e7a9c4c11\nContent-Type: application/json\n\n{\n  \"content\": \"Traceback (most recent call last): ...\",\n  \"title\": \"prod crash 2024-05-01\",\n  \"language\": \"python\",\n  \"visibility\": \"unlisted\",\n  \"expires_in\": \"1d\",\n  \"burn_after_read\": false\n}", caption: "Request" },
        { t: "code", lang: "json", code: "HTTP/1.1 201 Created\n\n{\n  \"id\": \"Xk29fQpa7B\",\n  \"url\": \"https://paste.io/Xk29fQpa7B\",\n  \"raw_url\": \"https://pastecontent.io/Xk29fQpa7B\",\n  \"size_bytes\": 1843,\n  \"visibility\": \"unlisted\",\n  \"created_at\": \"2024-05-01T10:15:00Z\",\n  \"expires_at\": \"2024-05-02T10:15:00Z\",\n  \"delete_token\": \"dt_9f3a...\"\n}", caption: "Response. Anonymous creators get a one-time delete_token to delete their paste later." },
        { t: "list", ordered: false, items: [
          "**Idempotency.** A retried create with the same `Idempotency-Key` returns the same id rather than creating a second paste. Without it, a flaky mobile network produces duplicate pastes and orphan objects ([[idempotency-exactly-once]]).",
          "**Large uploads.** For content above 1 MB: `POST /v1/pastes/uploads` returns a presigned object-storage POST (URL plus policy fields, including a size limit where the store supports one; otherwise the complete step checks size and deletes oversized objects) and a `paste_id`; the client uploads the bytes, then calls `POST /v1/pastes/{id}/complete`. The server verifies size and content hash before making the paste visible. This keeps big bodies off the application servers.",
          "**Errors.** 400 malformed, 401 for private operations, 403 not owner, 404 unknown, 410 expired or removed, 413 payload too large, 422 rejected by content policy, 429 rate limited with `Retry-After`.",
          "**Rate limits.** Anonymous: 10 creates per hour per IP; registered: 100 per hour per user; plus a byte budget per day (for example 50 MB per anonymous IP). Token buckets at the gateway ([[rate-limiting-algorithms]], [[api-gateway]])."
        ] },
        { t: "h", text: "Read, list, delete" },
        { t: "table", head: ["Endpoint", "Purpose", "Notes"], rows: [
          ["GET /{id}", "HTML page with highlighted code", "Static shell plus content; cacheable at the CDN for public and unlisted pastes."],
          ["GET pastecontent.io/{id}","Raw text, `Content-Type: text/plain; charset=utf-8`, `X-Content-Type-Options: nosniff`", "Served from a separate cookieless domain (see abuse section)."],
          ["GET /v1/pastes/{id}", "Metadata JSON", "Visibility and ownership checked."],
          ["GET /v1/users/me/pastes?cursor=&limit=", "List own pastes", "Cursor on `(created_at, id)`."],
          ["GET /v1/pastes/recent?cursor=", "Recent public pastes", "Public only; from a small capped index."],
          ["DELETE /v1/pastes/{id}", "Delete", "Owner (bearer) or `delete_token`. Triggers CDN purge."]
        ], caption: "Read and management endpoints." }
      ]
    },
    {
      id: "data-model",
      title: "Data model and storage choice",
      blocks: [
        { t: "p", text: "Two kinds of data with opposite shapes: the **content** (large, immutable, written once, read by key) and the **metadata** (small, queried by id, by owner and by expiry). Use two stores." },
        { t: "table", head: ["Store", "Key / schema", "Why"], rows: [
          ["Object storage (S3, GCS, Azure Blob)", "key `pastes/{id[0:2]}/{id}`, value = UTF-8 bytes (gzip-compressed), metadata: content-type, size, sha256", "Cheap per GB, durable (11 nines claimed by major providers), unlimited scale, serves ranges and presigned URLs. The prefix on the first two id characters avoids hot index partitions on older object stores."],
          ["Metadata DB: table pastes", "PK `id`; columns: owner_id, title, language, visibility, size_bytes, content_hash, object_key, created_at, expires_at, burn_after_read, status (ACTIVE, EXPIRED, REMOVED, PENDING), scan_status", "Point lookup on every read. About 200 B per row."],
          ["Metadata DB: user_pastes", "PK `owner_id`, SK `created_at desc, id`", "List a user's pastes without scanning every partition."],
          ["Metadata DB: expiry_index", "PK `expiry_hour` (timestamp truncated to the hour), SK `expires_at, id`", "The cleanup worker reads one hour-bucket at a time; no full-table scan."],
          ["Metadata DB: recent_public", "Capped list (Redis list or a small table) of last N public ids", "Serves the 'recent pastes' page cheaply."]
        ], caption: "Logical model. The content store holds 98% of the bytes; all the querying by owner and expiry happens in the metadata store." },
        { t: "h", text: "Why this database for metadata?" },
        { t: "compare", title: "Metadata store options", items: [
          { name: "Managed key-value / wide-column (DynamoDB, Cassandra)", pros: ["Single-key lookup by id is its native operation; hash partitioning scales to billions of rows.", "TTL attribute deletes expired rows automatically; conditional put guarantees id uniqueness.", "Multi-AZ replication and failover are built in ([[nosql-types]])."], cons: ["The expiry and user-list queries need their own tables or indexes, maintained by the application.", "Cross-item transactions are limited."], useWhen: "Default for this design." },
          { name: "Sharded relational (MySQL, Postgres)", pros: ["Secondary indexes on owner and expiry are one line of DDL; transactions available.", "730 GB is well within a single replicated primary for years."], cons: ["Sharding and failover are yours to run once you outgrow one primary ([[sharding-partitioning]]).", "Deleting millions of expired rows per day causes bloat and vacuum or purge pressure."], useWhen: "Small team, moderate scale, wants simplicity. A perfectly valid answer; say so." },
          { name: "Store the content in the database too", pros: ["One system; transactional create (content and metadata atomically)."], cons: ["36.5 TB of blobs in a database bloats backups, replicas and caches; per-GB cost is several times higher than object storage.", "Large rows hurt buffer cache efficiency for the small hot metadata."], useWhen: "Only for tiny pastes under a few KB, as an inline optimisation (see deep dive 1)." }
        ] },
        { t: "p", text: "**Shard key: `id`.** Ids are random, so hash partitioning is uniform. All hot-path operations (read, delete, expire) are keyed by id. The `user_pastes` and `expiry_index` tables use different partition keys because they serve different queries; they are derived data written after the primary row, repaired by a reconciliation job if a write is lost. A paste missing from the owner's list for a few seconds is an acceptable inconsistency ([[consistency-models]])." },
        { t: "callout", kind: "tip", title: "Commit point", text: "The metadata row with `status = ACTIVE` is the commit point of a create. The object is written first, the row second. A crash between them leaves an orphan object, which is harmless garbage found by a periodic sweep (objects older than one hour with no metadata row). The reverse order would create rows pointing at nothing, which are visible errors." }
      ]
    },
    {
      id: "high-level-design",
      title: "High-level design: naive, scaled, hardened",
      blocks: [
        { t: "h", text: "Version 1: one server" },
        { t: "p", text: "A web app writes the text into a `pastes(id, content text, expires_at)` table and reads it back. It works at hobby scale. It breaks as follows: content bloats the database, every read hits the database, a big upload ties up an app worker, expired rows are never deleted, and anyone can fill your disk with 1 GB pastes." },
        { t: "h", text: "Version 2: separate bytes from facts" },
        { t: "list", ordered: true, items: [
          "Move content to **object storage**; keep metadata in the database. The app server becomes a thin coordinator.",
          "Put a **CDN** in front of reads; immutable content gets long TTLs ([[cdn]]).",
          "Add a **cache** for metadata (id to object key, visibility, expiry) so the origin path avoids the database for hot pastes ([[cache-strategies]]).",
          "Offload large uploads with **presigned URLs** so bytes flow client to object store directly.",
          "Add an **expiry worker** driven by the expiry index, not a table scan."
        ] },
        { t: "h", text: "Version 3: harden" },
        { t: "list", ordered: true, items: [
          "Asynchronous **content scanning** pipeline (secrets, malware, spam, policy) with a `PENDING` to `ACTIVE` state machine for risky cases.",
          "Serve raw content from a **separate cookieless domain** with `nosniff` and restrictive headers.",
          "**Rate limits and byte budgets** per IP and per user at the gateway.",
          "**Takedown path** that deletes the object, marks metadata `REMOVED`, evicts caches and purges the CDN."
        ] },
        { t: "diagram", dir: "LR", caption: "Pastebin architecture. Bytes flow through object storage and the CDN; metadata through the cache and database; background workers handle expiry and scanning.", nodes: [
          { id: "u", label: "Browser / API client", kind: "client" },
          { id: "cdn", label: "CDN", kind: "cdn", sub: "immutable content" },
          { id: "gw", label: "API gateway", kind: "gateway", sub: "auth, rate limit, size cap" },
          { id: "app", label: "Paste service", kind: "service", sub: "stateless" },
          { id: "cache", label: "Redis", kind: "cache", sub: "metadata cache" },
          { id: "meta", label: "Metadata store", kind: "db", sub: "pastes, user_pastes, expiry_index" },
          { id: "obj", label: "Object storage", kind: "storage", sub: "paste bytes" },
          { id: "q", label: "Event queue", kind: "queue", sub: "created / deleted" },
          { id: "scan", label: "Scanner workers", kind: "worker" },
          { id: "exp", label: "Expiry worker", kind: "cron" }
        ], edges: [
          { from: "u", to: "cdn", label: "GET paste" },
          { from: "cdn", to: "gw", label: "miss" },
          { from: "u", to: "gw", label: "POST create" },
          { from: "gw", to: "app" },
          { from: "app", to: "cache", label: "metadata" },
          { from: "app", to: "meta", label: "on miss / writes" },
          { from: "app", to: "obj", label: "put / get bytes" },
          { from: "app", to: "q", label: "PasteCreated", dashed: true },
          { from: "q", to: "scan" },
          { from: "scan", to: "meta", label: "scan_status", dashed: true },
          { from: "exp", to: "meta", label: "read hour bucket" },
          { from: "exp", to: "obj", label: "delete" }
        ] },
        { t: "h", text: "Core flow 1: create" },
        { t: "sequence", caption: "Create path for a small paste. Object write first, metadata commit second.", actors: [{ id: "c", label: "Client" }, { id: "g", label: "Gateway" }, { id: "p", label: "Paste service" }, { id: "o", label: "Object store" }, { id: "m", label: "Metadata DB" }, { id: "q", label: "Queue" }], steps: [
          { from: "c", to: "g", text: "POST /v1/pastes {content, expires_in}", note: "body size capped at 512 KB (anon)" },
          { from: "g", to: "p", text: "authenticated, within rate limit" },
          { from: "p", to: "p", text: "validate UTF-8, length, visibility; generate id = 10 random base62 chars" },
          { from: "p", to: "o", text: "PUT pastes/Xk/Xk29fQpa7B (gzip, sha256, If-None-Match: *)" },
          { from: "o", to: "p", text: "200 OK", dashed: true },
          { from: "p", to: "m", text: "PUT pastes[id] IF NOT EXISTS, status ACTIVE + expiry_index row" },
          { from: "m", to: "p", text: "committed", dashed: true },
          { from: "p", to: "q", text: "emit PasteCreated (for scanning)", dashed: true },
          { from: "p", to: "c", text: "201 {id, url, delete_token}", dashed: true }
        ] },
        { t: "p", text: "Narration. The gateway rejects oversized bodies before any application code runs. The id comes from a cryptographic random source, not a counter, so unlisted links cannot be enumerated. Because the object is written before the row, the object PUT itself must be **create-only** (S3 and Azure support `If-None-Match: *`, GCS `ifGenerationMatch=0`): otherwise a one-in-a-quarter-billion id collision would overwrite someone else's paste before the conditional insert ever noticed. On either failure, pick a new id. To make retries safe, record the `Idempotency-Key` with the chosen id before the upload, so a retry reuses that id (finding its own object already there counts as success). The object is stored compressed (assume text compresses 3 to 5 times, which depends on the data; even the low end is a real saving on 36 TB). Only after the object is durably stored does the metadata row make the paste visible. Scanning is asynchronous so it never adds latency to the creator." },
        { t: "h", text: "Core flow 2: read" },
        { t: "sequence", caption: "Read path with CDN, metadata cache and object store.", actors: [{ id: "b", label: "Browser" }, { id: "cdn", label: "CDN" }, { id: "p", label: "Paste service" }, { id: "r", label: "Redis" }, { id: "m", label: "Metadata DB" }, { id: "o", label: "Object store" }], steps: [
          { from: "b", to: "cdn", text: "GET /Xk29fQpa7B" },
          { from: "cdn", to: "b", text: "HIT: serve cached body", dashed: true, note: "TTL = min(remaining life, 1h); most reads end here" },
          { from: "cdn", to: "p", text: "MISS: forward request" },
          { from: "p", to: "r", text: "GET meta:Xk29fQpa7B" },
          { from: "r", to: "p", text: "miss", dashed: true },
          { from: "p", to: "m", text: "read pastes[id]" },
          { from: "m", to: "p", text: "{status, expires_at, visibility, object_key}", dashed: true },
          { from: "p", to: "p", text: "reject if EXPIRED, REMOVED or not authorised (410/404/403)" },
          { from: "p", to: "o", text: "GET object_key" },
          { from: "o", to: "p", text: "bytes (gzip)", dashed: true },
          { from: "p", to: "cdn", text: "200 + Cache-Control (public pastes only)", dashed: true },
          { from: "cdn", to: "b", text: "200 content", dashed: true }
        ] },
        { t: "p", text: "Narration. The CDN absorbs repeat reads of popular pastes. On a miss the paste service consults the metadata cache, then the database, and enforces expiry and visibility on **every origin request**: the expiry check is the authoritative read-time enforcement, independent of when the cleanup worker physically deletes the object. Only public and unlisted pastes get a public `Cache-Control`; private pastes are served with `private, no-store` and never cached by shared caches." }
      ]
    },
    {
      id: "deep-dive-1",
      title: "Deep dive 1: where do the bytes live, and how are they served?",
      blocks: [
        { t: "p", text: "The central design decision is the content store. The metadata/blob split is easy to say; the interesting question is whether small pastes deserve different treatment and how the read path stays cheap." },
        { t: "compare", title: "Content storage options", items: [
          { name: "Content column in the metadata DB", pros: ["Atomic create; one network hop; simple backups.", "Fine for pastes under 4 to 16 KB."], cons: ["36 TB in a database is expensive, hard to back up and bloats caches.", "Large pastes (MB) cause row-size limits and replication lag."], useWhen: "Prototype or the small-paste fast path." },
          { name: "Object storage for everything", pros: ["Cost per GB lowest of any option; effectively unlimited; durable.", "Presigned upload and CDN origin support are native.", "One code path."], cons: ["Each read is an HTTP request with first-byte latency well above a database lookup, which is why we cache and use a CDN.", "A small-object-heavy workload pays per-request charges; 20 million GETs a day is trivially cheap but worth noting."], useWhen: "Default." },
          { name: "Hybrid: inline small, object store large", pros: ["Small pastes (the median) are served from the metadata read with no second hop.", "Large ones get the cheap storage path."], cons: ["Two code paths and a threshold to tune; migration between modes adds complexity."], useWhen: "Optimise later, if object-store GET latency shows up in profiles." },
          { name: "Distributed file system (HDFS, GFS style)", pros: ["High throughput for big files."], cons: ["Built for large files and batch work; poor for billions of small objects (the HDFS design targets large files and tens of millions of files per instance) and operationally heavy ([[distributed-file-systems]])."], useWhen: "Not here." }
        ] },
        { t: "p", text: "**Decision: object storage for all content, with a CDN in front, and the hybrid inline path noted as a later optimisation.** Stating the optimisation without building it shows judgement: do the simple thing, know the next step." },
        { t: "h", text: "Why immutability makes the read path nearly free" },
        { t: "p", text: "Because a paste never changes, its bytes can be cached everywhere for as long as it lives. The CDN and browser can hold it with `Cache-Control: public, max-age=3600`, and the only invalidation events are delete and expiry. For expiry you set the TTL to the smaller of one hour and the remaining life, so the CDN stops serving it on time without any purge. For delete and takedown you issue an explicit CDN purge by URL; if purge fails or lags, the worst case is bounded by the TTL, which is why the TTL is not days." },
        { t: "p", text: "A content-addressed variant stores the object under `sha256(content)` and keeps the paste id as a pointer. Identical pastes (for example the same popular error log) share storage. It saves space only if duplicates are frequent, and costs reference counting on delete (you cannot delete the blob while another paste points to it), which is a classic source of bugs. We skip it, and mention it as a space optimisation with a garbage-collection cost." },
        { t: "h", text: "Serving safely" },
        { t: "list", ordered: false, items: [
          "**Serve raw text from a different registrable domain** (for example `pastecontent.io`, not a subdomain of the main site) with no cookies. If a user pastes `<script>` and a browser ever interprets it as HTML, it executes in an origin that has no session to steal.",
          "**`Content-Type: text/plain; charset=utf-8` and `X-Content-Type-Options: nosniff`** so browsers do not sniff a paste into HTML.",
          "**Render highlighted pages on the client** with the paste inserted as text (never `innerHTML`), plus a strict Content-Security-Policy. Server-side highlighting is possible but must escape output.",
          "**Compress at rest and on the wire.** Assume text compresses 3 to 5 times (workload dependent), cutting 36.5 TB to roughly 10 TB and bandwidth proportionally."
        ] },
        { t: "h", text: "Burn after read" },
        { t: "p", text: "The first successful read must delete the paste and no second read may succeed, even under concurrency and across CDN edges. That conflicts with caching, so burn-after-read pastes are **never cached** (`no-store`) and are read through an atomic transition: `UPDATE pastes SET status = 'BURNED' WHERE id = ? AND status = 'ACTIVE'` (or a conditional write returning the old value). Only the request that sees the successful transition returns the content; others get 410. The object is then deleted asynchronously. Note the failure mode: if the server crashes after the transition but before sending the response, the content is lost. That is inherent (the user sees an error and the paste is gone); document it, or relax to 'burned after N minutes from first read'." }
      ]
    },
    {
      id: "deep-dive-2",
      title: "Deep dive 2: ids, expiry and cleanup at scale",
      blocks: [
        { t: "h", text: "Id generation" },
        { t: "p", text: "In [[cs-url-shortener]] we used leased counter ranges because the short code had to be short (7 characters) and the space got reasonably full. Here the link is the **access control** for unlisted pastes, so the requirement is unguessability above all. Compare:" },
        { t: "table", head: ["Scheme", "Collision handling", "Guessability", "Verdict"], rows: [
          ["Counter + base62", "None needed", "Sequential: anyone can walk all pastes, including unlisted ones", "Reject"],
          ["Counter + scramble", "None needed", "Obfuscated but reversible if constants leak; sequentiality hidden, not eliminated", "Acceptable, but unnecessary here"],
          ["10 random base62 chars (CSPRNG)", "Probability 4.4e-9 per insert at 5 years' volume; handled by conditional insert and retry", "A guess hits a valid paste with probability about 4.4e-9; at 100 guesses per second a scanner finds one valid link per ~27 days of continuous trying", "Chosen"],
          ["UUIDv4 (122 random bits)", "Negligible", "Excellent", "36 chars in the link; fine for API ids, ugly for sharing. See [[id-generation]]."],
          ["Hash of content", "Same content collides by design", "Anyone who has the text can compute the link", "Reject for unlisted pastes: it leaks existence"]
        ], caption: "Id schemes. Random wins because the id space is sparse, so uniqueness by construction is unnecessary." },
        { t: "p", text: "The arithmetic behind the guessing row: one guess succeeds with probability 3.65e9 / 8.39e17 = 4.4e-9, so you expect 2.3e8 guesses per hit; at 100 guesses per second that is 2.3e6 seconds, about 27 days. Rate limiting 404s per IP stretches this much further. If your threat model includes sensitive content, 16 characters (95 bits) or 22 (131 bits) are cheap to adopt. Say that an unlisted link is **security by capability**, comparable to a Google Docs 'anyone with the link' share, not real authentication." },
        { t: "h", text: "Expiry: three separate jobs" },
        { t: "p", text: "Candidates often say 'a cron job deletes expired pastes' and stop. There are three distinct requirements, each solved differently:" },
        { t: "steps", title: "Expiry in three layers", items: [
          { title: "1. Stop serving immediately (correctness)", text: "Every origin read compares `expires_at` with the clock and returns 410 if past. CDN TTLs are capped at the remaining life so edges stop on time. This layer alone makes expiry **logically exact** even if no deletion ever runs." },
          { title: "2. Delete the metadata (hygiene)", text: "Use the store's native TTL where available (DynamoDB TTL only promises deletion within a few days of expiry, which is fine because layer 1 enforces correctness; once the row is gone a read returns 404 rather than 410, so keep a tombstone if that matters). In a relational store, a worker reads the hour-bucket from `expiry_index` and deletes rows in small batches, throttled to avoid replication lag." },
          { title: "3. Delete the bytes (cost)", text: "The expiry worker deletes the object by key. Batch deletes (S3 supports up to 1,000 keys per request) make 2 million deletes a day cheap. As a backstop, an object-store lifecycle rule on a tag such as `expire-days=N` deletes objects at day granularity even if the worker is down, and a nightly reconciliation compares object listings with metadata to remove orphans." }
        ] },
        { t: "p", text: "Why not rely on the object store lifecycle alone? Lifecycle rules work at day granularity and by prefix or tag, so they cannot honour a 10-minute expiry; that is why layer 1 exists. Why not scan the whole table for `expires_at < now`? In a hash-partitioned store, without an index keyed by time that means scanning all 3.65e9 rows; the hour-bucketed `expiry_index` converts 'find expired' into 'read one small partition', and the worker keeps a cursor so it can resume after a crash. Idempotent deletes (deleting a missing object succeeds) make retries safe." },
        { t: "callout", kind: "warn", title: "Clock skew", text: "Expiry compares timestamps from different machines. Use a single time source for `expires_at` (set on the paste service from synchronised NTP or the database's own clock) and accept second-level skew. For burn-after-read use state transitions, not timestamps. See [[time-and-clocks]]." },
        { t: "h", text: "Orphans and partial failures" },
        { t: "list", ordered: false, items: [
          "**Object written, metadata failed:** orphan object. Sweep objects older than an hour that lack a metadata row.",
          "**Metadata deleted, object delete failed:** the object is unreachable (no one has the key mapping) but still costs money. The worker retries; the nightly reconciliation catches stragglers.",
          "**User deletes during CDN cache lifetime:** the purge call and TTL bound the staleness; the delete API returns success only after the metadata is marked `REMOVED` and the Redis entry is overwritten with that marker (read-path cache fills use `SET NX` so a racing miss cannot restore the old value), so origin reads stop immediately."
        ] }
      ]
    },
    {
      id: "deep-dive-3",
      title: "Deep dive 3: abuse, limits and content safety",
      blocks: [
        { t: "p", text: "Open paste sites are a favourite hosting place for leaked credentials, phishing kits, malware configs and spam. Interviewers who work on trust and safety will ask. The design must make abuse expensive to commit and cheap to remove." },
        { t: "compare", title: "Where to apply controls", items: [
          { name: "At the edge (gateway)", pros: ["Cheapest place to drop bad traffic: rate limits per IP and per account, body size caps, byte budgets, CAPTCHA for anonymous bursts."], cons: ["Cannot see content semantics; shared IPs (NATs, VPNs) cause false positives."], useWhen: "Always; first line." },
          { name: "Synchronous scan at create", pros: ["Reject known-bad content before it is ever visible: blocklist of hashes of known malicious content, regexes for obvious secrets (private key headers, cloud key patterns)."], cons: ["Adds latency; heavy scanning (virus engines) is too slow for the request path."], useWhen: "Cheap checks only, within a few milliseconds." },
          { name: "Asynchronous scan after create", pros: ["Deeper analysis (classifiers, URL reputation for links inside the paste, secret detection with validation) without slowing the user.", "Can quarantine retroactively: flip status to REMOVED and purge."], cons: ["Bad content is briefly live; the CDN may already hold it."], useWhen: "The main detection layer. For high-risk anonymous users, hold the paste in `PENDING` until the scan passes." },
          { name: "User reports and legal takedown", pros: ["Catches what machines miss; required for legal compliance (copyright notices, court orders)."], cons: ["Slow and manual; needs tooling and an audit trail."], useWhen: "Always, with a queue, SLAs and an admin console." }
        ] },
        { t: "list", ordered: false, items: [
          "**Size limits** are a denial-of-service and cost control. Enforce at the gateway by `Content-Length` and again while streaming (a client can lie). Cap at 512 KB for anonymous and 10 MB for registered users, with a daily byte budget per IP and account.",
          "**Rate limits and reputation.** Token buckets per IP and per account; escalate to CAPTCHA or proof-of-work on suspicious patterns (many pastes containing the same URL). See [[cs-rate-limiter]] for the distributed implementation.",
          "**Secret leak response.** Detect cloud-provider key patterns and notify the provider's abuse programs; some providers revoke leaked keys automatically. This is optional but a mark of a mature answer.",
          "**Takedown pipeline.** One internal operation `remove(id, reason)` that marks metadata `REMOVED`, deletes the object (or moves it to a quarantine bucket for legal hold), evicts the Redis entry and purges the CDN. Log who did what for audit.",
          "**Hash blocklist.** Keep the sha256 of removed content; new uploads with a matching hash are rejected immediately, so a spammer cannot repost the same payload.",
          "**Privacy.** Do not log paste content; encrypt objects at rest; private pastes require authenticated reads and are never cached publicly. Provide a way for users to delete their data (regulatory expectations such as GDPR erasure requests may apply to hosted content)."
        ] },
        { t: "callout", kind: "sde2", title: "What earns credit", text: "Naming the **separate-domain, nosniff** defence for raw content, the **async scan with retroactive quarantine**, and a single **takedown operation that clears every cache layer** shows you think about operating the system, not only building it." }
      ]
    },
    {
      id: "scaling-bottlenecks",
      title: "Scaling, failure handling and bottlenecks",
      blocks: [
        { t: "table", head: ["Scale", "What breaks first", "Fix"], rows: [
          ["10x (7,000 peak reads/s, 700 writes/s)", "Metadata DB reads if the cache is cold; app servers on large bodies", "Larger Redis; more app instances; CDN does most of the work; presigned uploads keep bytes off app servers."],
          ["100x (70,000 reads/s, 3.65 PB of content over 5 years without expiry)", "Object store request rates on a hot prefix; CDN origin shield; expiry worker throughput", "Hash-prefixed keys (we already use `id[0:2]`) spread load; origin shield collapses duplicate CDN misses; shard the expiry worker by hour-bucket and partition range."],
          ["A viral paste (1M views in an hour)", "All requests share one CDN key and one origin key", "Immutable content: the CDN serves it from every edge after one origin fetch per edge. This is the easy case; the hard case is a viral *private* paste, which cannot be cached publicly."]
        ], caption: "Scale walk-through." },
        { t: "h", text: "Hot keys" },
        { t: "p", text: "Because pastes are immutable and public ones are CDN-cacheable, hot keys mostly resolve at the edge. The remaining hot path is the metadata read for a CDN miss storm right after a paste goes viral, when hundreds of edges miss simultaneously. Use CDN request collapsing ('origin shield'), single-flight in the paste service, and a short in-process cache of metadata ([[cache-pitfalls]])." },
        { t: "h", text: "Failure handling and degradation" },
        { t: "list", ordered: false, items: [
          "**Object store unavailable:** reads of non-cached pastes fail; CDN keeps serving cached ones (use `stale-if-error` to serve stale on origin errors). Creates fail with 503 and a retry hint, since we cannot ack a paste whose bytes are not durable. Do not fall back to storing content in the DB, which would later need migration.",
          "**Metadata store degraded:** serve from Redis; reject creates if writes fail. Reads of uncached ids fail closed (404/503), never serve without checking expiry and visibility.",
          "**Redis down:** fall back to the metadata store with a circuit breaker and load shedding ([[circuit-breaker-bulkhead]], [[timeouts-load-shedding]]).",
          "**Scanner backlog:** pastes remain ACTIVE (low risk) or PENDING (high risk anonymous); alert on queue lag. Scanning is best-effort for latency, mandatory for eventual correctness.",
          "**Expiry worker down:** logical expiry still holds through read-time checks. Storage grows until it recovers, which is a cost problem, not a correctness problem. Alert on bucket lag."
        ] },
        { t: "h", text: "Consistency choices" },
        { t: "p", text: "Metadata reads at eventual consistency are fine except for two cases: **read-your-writes right after create** (the creator opens the link immediately; solved by writing the cache entry on create, or reading at quorum for the first minute), and **delete/takedown** (read at a consistency level that sees the REMOVED marker, or invalidate caches explicitly). See [[replication-lag-patterns]] and [[quorums]]." },
        { t: "h", text: "Multi-region" },
        { t: "p", text: "Content is immutable, so replicating it is trivial: enable cross-region replication on the bucket (or write to a multi-region bucket) and replicate metadata asynchronously. Reads are served from the nearest region; creates go to the home region of the user, and ids are random so there is no cross-region coordination. After a regional failover a paste created in the last seconds may be missing; acceptable under the stated durability goal if documented as an RPO of seconds. See [[multi-region-architecture]] and [[disaster-recovery]]." }
      ]
    },
    {
      id: "tradeoffs-alternatives",
      title: "Trade-offs and alternatives we did not choose",
      blocks: [
        { t: "table", head: ["Alternative", "Why not", "When it wins"], rows: [
          ["Everything in one relational database", "36 TB of blobs makes backup, replication and caching painful and costly.", "Prototype; very small deployment; pastes capped at a few KB."],
          ["Mutable pastes with edit in place", "Needs cache invalidation at the CDN, concurrency control, and version semantics.", "A collaborative product ([[cs-google-docs]]). For pastes, 'fork to edit' is simpler."],
          ["Content-addressed storage (sha256 as key)", "Saves space on duplicates but needs reference counting and leaks existence through predictable ids.", "A dedup-heavy corpus such as build artifacts or file sync ([[cs-dropbox]])."],
          ["Sequential or scrambled-counter ids", "Weaker unguessability than random ids; counter coordination unnecessary at this density.", "When ids must be short and the namespace is dense ([[cs-url-shortener]])."],
          ["Cron job scanning for expired rows", "Full scan on billions of rows; cannot give exact expiry.", "Small tables."],
          ["Lifecycle rules only for expiry", "Day granularity; cannot honour short expiries or burn-after-read.", "As a backstop, which we do use."],
          ["Synchronous heavy scanning on create", "Adds seconds to every create; most pastes are benign.", "A very high-risk surface where nothing may be visible before review."],
          ["Strong consistency everywhere", "Raises latency and reduces availability for a read path that tolerates seconds of lag.", "Not needed except around delete and burn-after-read."]
        ], caption: "Rejected options." }
      ]
    },
    {
      id: "followups",
      title: "Interviewer follow-ups with strong answers",
      blocks: [
        { t: "h", text: "1. How do you implement 'burn after read' with CDN caching and multiple servers?" },
        { t: "p", text: "Mark such pastes `no-store` so no cache holds them, and read through an atomic compare-and-set on `status` from ACTIVE to BURNED. Exactly one request wins the transition and returns the content; every other request, on any server, gets 410. The object is deleted afterwards. Acknowledge the edge case: a crash after the transition and before the response loses the content." },
        { t: "h", text: "2. How would you support search across public pastes?" },
        { t: "p", text: "Emit `PasteCreated` events to a stream; an indexer consumes them and writes public, scanned pastes into a search cluster ([[search-engines]]). Index only a truncated prefix (for example the first 10 KB) plus title and language, to bound index size. Never index unlisted or private pastes. Expiry and takedown publish delete events that remove documents. The index is eventually consistent, and the authoritative visibility check still happens at read time." },
        { t: "h", text: "3. A user uploads a 2 GB file. What happens?" },
        { t: "p", text: "The gateway rejects it on `Content-Length` with 413; if the header is absent or false, the streaming reader aborts at the cap. Large legitimate uploads use a presigned POST with a size condition enforced by the object store where it supports one (a plain presigned PUT URL generally does not carry a size limit, so the complete step also checks size and deletes oversized objects), so the app tier never buffers them." },
        { t: "h", text: "4. How do you keep the 'recent public pastes' page cheap and safe?" },
        { t: "p", text: "A capped Redis list of the last few hundred public paste ids, appended after the scan passes, with titles escaped on render. Not a database query per page view, and the page itself is cached for a few seconds at the CDN." },
        { t: "h", text: "5. How do you migrate data if we change the id format or storage layout?" },
        { t: "p", text: "The metadata row holds an explicit `object_key`, so the layout can change per paste: new pastes use the new layout, old ones keep resolving, and a background job migrates and rewrites `object_key`. Ids are opaque strings; a longer id format is just another key. Indirection through the metadata row is what makes layout changes cheap." },
        { t: "h", text: "6. What if a paste contains a leaked database password and the owner asks to delete it urgently?" },
        { t: "p", text: "The delete API marks `REMOVED` first (origin reads stop at once), then deletes the object, evicts Redis and purges the CDN by URL. Mention that copies already fetched by third parties cannot be recalled and that the correct remediation for a leaked secret is rotation. Provide an expedited takedown path with a pager for such reports." },
        { t: "h", text: "7. How do you prove durability of 'acknowledged' pastes?" },
        { t: "p", text: "We acknowledge only after the object store has confirmed the write (strongly consistent for new objects in major providers) and the metadata commit succeeded at quorum. A periodic verification job samples pastes, fetches the object and compares sha256 with the stored hash. Versioning on the bucket protects against accidental deletes by our own cleanup bugs, a real failure mode, but then a delete only adds a delete marker: add a lifecycle rule that expires noncurrent versions after a short window, and have takedown delete the specific version." }
      ]
    },
    {
      id: "sde2-bar",
      title: "What the SDE-2 bar looks like",
      blocks: [
        { t: "table", head: ["Dimension", "Merely adequate", "Strong hire"], rows: [
          ["Storage", "Puts text in a database or says 'S3'.", "Splits bytes from metadata with numbers (36.5 TB vs 0.73 TB), explains commit order and orphan cleanup, notes the inline-small optimisation."],
          ["Ids", "Reuses the URL shortener approach.", "Explains why random ids fit here (sparse space, capability links), does the guess-probability math, notes conditional insert for collisions."],
          ["Expiry", "'A cron job deletes old rows.'", "Three layers: read-time enforcement, hour-bucketed metadata cleanup, object deletion with lifecycle backstop; handles clock skew and idempotent retries."],
          ["Caching", "Redis in front.", "Uses immutability: CDN with TTL bounded by remaining life, private pastes never cached, purge on takedown, burn-after-read no-store."],
          ["Abuse", "Not mentioned or one line.", "Edge limits, async scanning with PENDING state, hash blocklist, separate raw-content domain with nosniff, takedown that clears every cache."],
          ["Failure thinking", "Notes replication.", "Says what degrades when object store, metadata store, Redis, scanner or expiry worker is down."],
          ["Judgement", "Adds Kafka, sharding and microservices for 700 reads per second.", "Calls the traffic small, keeps the design to a few components, and justifies each by a number."]
        ], caption: "Calibration for Pastebin." },
        { t: "h", text: "Common red flags" },
        { t: "list", ordered: false, items: [
          "Storing multi-megabyte blobs in a relational row and then asking how to scale the database.",
          "Serving user text from the main application domain with cookies and no content-type hardening (stored XSS).",
          "Expiry implemented only as a cron delete, so expired pastes remain readable for hours.",
          "Sequential ids for unlisted pastes.",
          "No size limits or rate limits, so one client can fill the storage budget.",
          "Writing metadata before the object, producing rows that point to nothing.",
          "Letting the CDN cache private pastes."
        ] },
        { t: "callout", kind: "sde2", title: "The 60-second summary", text: "Content is immutable text stored compressed in object storage under a random 10-character id; metadata (owner, visibility, expiry, object key) lives in a partitioned key-value store keyed by id, committed after the object write. Reads go CDN, then Redis, then DB and object store, checking expiry and visibility on every origin hit. Expiry is enforced at read time, then cleaned from an hour-bucketed index, with object lifecycle as a backstop. Abuse is handled by gateway limits, async scanning, a separate cookieless content domain and a takedown path that purges every cache." }
      ]
    }
  ],
  takeaways: [
    "Split bytes from facts: 36.5 TB of paste text belongs in object storage, while 0.73 TB of metadata lives in a small partitioned key-value or relational store keyed by paste id.",
    "Immutable content makes caching nearly free: CDN TTL equals the lesser of one hour and remaining life, and the only invalidations are delete, expiry and takedown.",
    "Commit order matters: write the object first, then the metadata row; a crash leaves a harmless orphan object, never a visible paste with no content.",
    "Random 10-character base62 ids (59.5 bits) make guessing and collisions negligible at 3.65e9 pastes; unlike a dense short-link space they need no counter coordination.",
    "Expiry is three jobs: exact enforcement at read time, metadata cleanup from an hour-bucketed expiry index, and object deletion with a lifecycle-rule backstop.",
    "Serve raw user text from a separate cookieless domain with text/plain and nosniff, and render client-side by inserting text, never HTML.",
    "Abuse is first-class: gateway rate limits and byte budgets, async content scanning with a PENDING state for risky users, a hash blocklist, and a takedown operation that clears Redis and the CDN.",
    "Burn-after-read requires an atomic status transition and no-store caching; its inherent failure mode (crash after transition) should be stated, not hidden."
  ],
  interviewQuestions: [
    { q: "Design Pastebin for 2 million new pastes a day.", level: "SDE-2", hint: "Separate content from metadata and derive the numbers.", answer: ["Estimate ~23 writes/s, ~231 reads/s (700 peak), 20 GB/day, 36.5 TB over 5 years: bytes are the problem, not QPS.", "Object storage for content under a random id; partitioned KV store for metadata; CDN and Redis for reads.", "Expiry enforced at read time, cleaned via hour-bucketed index; lifecycle as backstop.", "Abuse and security: limits, async scanning, separate content domain, takedown path."] },
    { q: "How do you implement expiry so that a 10-minute paste really disappears after 10 minutes?", level: "SDE-2", hint: "Distinguish serving from deleting.", answer: ["Read-time check of expires_at on every origin hit gives logical exactness regardless of cleanup.", "CDN TTL set to min(remaining life, 1h) so edges stop serving on time.", "Hour-bucketed expiry index lets a worker find expired items without a table scan; batch idempotent deletes.", "Bucket lifecycle rules as a coarse backstop; nightly orphan reconciliation."] },
    { q: "Why not store the paste text in the same database row as the metadata?", level: "SDE-2", hint: "Compare sizes, costs and cache behaviour.", answer: ["Content is 50x larger than metadata (36.5 TB vs 0.73 TB) and has a different access pattern.", "Blobs bloat replicas, backups and the buffer cache, hurting the small hot metadata.", "Object storage is cheaper per GB, durable and CDN-friendly; presigned uploads keep bytes off app servers.", "Inline storage is a valid optimisation for tiny pastes only."] },
    { q: "How do you stop your service from being used to host malware or leaked credentials?", level: "SDE-2", hint: "Layer controls: prevention, detection, response.", answer: ["Gateway rate limits, size caps and byte budgets; CAPTCHA for anonymous bursts.", "Cheap synchronous checks plus asynchronous scanning with PENDING state for risky users and retroactive quarantine.", "Hash blocklist of removed content; separate cookieless domain with nosniff for raw content.", "Takedown operation that marks REMOVED, deletes the object, evicts Redis and purges the CDN, with an audit log."] },
    { q: "What changes if pastes can be edited?", level: "SDE-2", hint: "What did immutability buy you?", answer: ["Immutability gave long CDN TTLs and no invalidation; editing in place needs purges, versions or ETags and concurrency control.", "Prefer fork-on-edit or versioned ids so each version stays immutable.", "If true in-place edit is required, use optimistic concurrency with a version number and short TTLs, accepting lower hit ratio."] },
    { q: "How would you handle a private paste that suddenly gets millions of views from authorised users?", level: "SDE-2", hint: "Private content cannot be public-cached.", answer: ["Shared caches cannot hold it without per-user authorisation; use signed, short-lived URLs or tokens that the CDN can validate at the edge.", "Cache authorisation decisions in Redis with short TTLs; keep object reads through origin shield.", "Scale app and cache tiers; the metadata path becomes the bottleneck, so add a local in-process cache."] }
  ],
  quiz: [
    { q: "A paste create crashes after the metadata row is committed but before the object upload completes (you wrote metadata first). What do users see?", options: ["A paste link that returns errors because the row points to a missing object", "Nothing; the row is invisible", "A duplicate paste", "The paste appears but with empty content from a retry"], answer: 0, explain: "Writing metadata first makes a visible paste whose bytes do not exist. Writing the object first and committing the metadata row second leaves only a harmless orphan object, which a sweep removes." },
    { q: "Your cleanup cron runs hourly. A user sets a 10-minute expiry and a scraper still fetches the paste 40 minutes later. Which design fix is most direct?", options: ["Run the cron every minute", "Check expires_at on every origin read and cap CDN TTL at the remaining life", "Increase object store replication", "Delete the metadata row first and the object later"], answer: 1, explain: "Correctness of expiry must not depend on a cleanup schedule. A read-time check and a CDN TTL bounded by remaining life give logical exactness; the cron is just storage hygiene." },
    { q: "Why is the CDN a particularly good fit for pastes compared with, say, a social feed?", options: ["Pastes are small", "Pastes are always public", "CDNs cannot cache dynamic content", "Paste content is immutable, so cached copies never become stale except on delete or expiry"], answer: 3, explain: "Immutability means cache invalidation is limited to delete and expiry events. Size is irrelevant, many pastes are unlisted or private (which need care), and CDNs can cache dynamic content with TTLs." },
    { q: "You choose 10 random base62 characters for ids at 3.65e9 pastes. Which statement is correct?", options: ["A new id collides with probability about 1 in 4, so retries are needed on most creates", "A new id collides with probability about 4.4e-9, so a conditional insert with rare retry is sufficient", "Collisions are impossible, so no conditional insert is needed", "Random ids cannot be used because they cannot be sharded"], answer: 1, explain: "n/N = 3.65e9 / 8.39e17 is about 4.4e-9. Collisions are rare but not impossible, so keep the conditional insert. Random ids shard perfectly under hash partitioning." },
    { q: "Raw paste text is served from https://paste.example.com/raw/ID on the same site as the logged-in web app, as text/html because a paste contains markup. What is the main risk?", options: ["Slower page loads", "Higher bandwidth", "Stored XSS: a malicious paste runs script with access to the main site's cookies and APIs", "Search engines will index it twice"], answer: 2, explain: "Attacker-controlled markup executing on the application's origin can read session data and call APIs. Serve raw content as text/plain with nosniff from a separate cookieless domain." },
    { q: "Burn-after-read pastes are cached at the CDN like other public pastes. What goes wrong?", options: ["Edges keep serving the content after the paste is burned, so it can be read many times", "Nothing; the first reader deletes the cache", "The paste cannot be created", "Reads become slower"], answer: 0, explain: "The origin only sees the first request; edges then serve cached copies indefinitely. Burn-after-read pastes must be no-store and use an atomic ACTIVE to BURNED transition at the origin." },
    { q: "At 100x scale, object-store 503 SlowDown errors appear on reads and writes. Every key shares a date prefix, such as pastes/2024-05-01/<id>, so today's traffic all lands on one prefix. What is the best fix?", options: ["Switch to a relational database", "Spread keys across prefixes, for example by leading with hash characters, and add an origin shield", "Reduce paste size limit to 1 KB", "Make the ids sequential"], answer: 1, explain: "Request rates are throttled per key prefix on some object stores; hash-leading keys distribute load. Origin shield cuts duplicate misses. Sequential ids would concentrate load on a prefix, the opposite of the fix." }
  ],
  flashcards: [
    { front: "Why separate paste content from metadata?", back: "Content is large, immutable and read by key (36.5 TB over 5 years); metadata is small (0.73 TB) and queried by id, owner and expiry. Object storage suits the first, a key-value store the second." },
    { front: "In what order do you write the object and metadata, and why?", back: "Object first, metadata second. The metadata row is the commit point; a crash in between leaves a harmless orphan object, not a visible paste with no content." },
    { front: "Three layers of expiry?", back: "Read-time check of expires_at (exact), metadata cleanup from an hour-bucketed expiry index or native TTL (hygiene), and object deletion with lifecycle backstop (cost)." },
    { front: "Why random ids instead of counters for Pastebin?", back: "The id is the capability for unlisted pastes, so it must resist enumeration. With 10 base62 chars the space is 8.4e17 and 5-year occupancy is 4.4e-9, so collisions and guesses are negligible." },
    { front: "How do you make burn-after-read safe?", back: "No-store caching plus an atomic conditional state change ACTIVE to BURNED; only the request that wins the transition returns content, others get 410." },
    { front: "Why serve raw pastes from a separate domain?", back: "To prevent stored XSS: if a browser ever executes a paste as HTML, it runs in a cookieless origin with no session, and nosniff plus text/plain stop content sniffing." },
    { front: "How large must the CDN TTL be for an expiring paste?", back: "No larger than the remaining life: TTL = min(remaining life, 1 hour) so edges stop serving at expiry without a purge." },
    { front: "How do you find expired pastes without a full scan?", back: "An expiry index partitioned by hour bucket; a worker reads one bucket at a time with a cursor and deletes in idempotent batches." },
    { front: "What does a takedown operation do?", back: "Marks metadata REMOVED, deletes or quarantines the object, evicts the Redis entry, purges the CDN and writes an audit record; it also stores the content hash to block re-uploads." },
    { front: "How are large uploads handled?", back: "A presigned object-store POST with a size condition where supported;the client uploads directly, then calls a complete endpoint that verifies size and hash before activating the paste." }
  ],
  resources: [
    { title: "System Design Primer: Design Pastebin.com (or Bit.ly)", url: "https://github.com/donnemartin/system-design-primer/blob/master/solutions/system_design/pastebin/README.md", type: "repo", author: "Donne Martin", why: "A compact worked solution with estimates; use it as the baseline and then add the expiry, abuse and security depth from this walkthrough.", free: true },
    { title: "Amazon S3: managing the lifecycle of objects", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/object-lifecycle-mgmt.html", type: "docs", author: "AWS", why: "Shows what lifecycle rules can and cannot do (day granularity, prefix and tag filters), which is why they are only a backstop for expiry.", free: true },
    { title: "S3 presigned URLs for uploads", url: "https://docs.aws.amazon.com/AmazonS3/latest/userguide/PresignedUrlUploadObject.html", type: "docs", author: "AWS", why: "The mechanism for letting clients upload large bodies directly to object storage without passing through app servers.", free: true },
    { title: "OWASP File Upload Cheat Sheet", url: "https://cheatsheetseries.owasp.org/cheatsheets/File_Upload_Cheat_Sheet.html", type: "article", author: "OWASP", why: "A checklist for limits, content-type handling and isolation of user-supplied content; maps directly to the abuse section.", free: true },
    { title: "MDN: X-Content-Type-Options", url: "https://developer.mozilla.org/en-US/docs/Web/HTTP/Headers/X-Content-Type-Options", type: "docs", author: "MDN", why: "Explains nosniff, the header that stops browsers from interpreting a text paste as script or HTML.", free: true }
  ],
  sources: [
    { title: 'Amazon S3 docs: Conditional writes', url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/conditional-writes.html', supports: 'An S3 write with If-None-Match prevents overwriting an existing object with the same key.' },
    { title: 'Google Cloud Storage docs: Request preconditions', url: 'https://cloud.google.com/storage/docs/request-preconditions', supports: 'A generation-match precondition of 0 lets a request proceed only if no live object with that name exists.' },
    { title: 'Microsoft docs: Conditional headers for Blob service operations', url: 'https://learn.microsoft.com/en-us/rest/api/storageservices/specifying-conditional-headers-for-blob-service-operations', supports: 'Azure Blob operations accept If-None-Match with the wildcard * to proceed only when the blob does not exist.' },
    { title: 'Amazon S3 API: DeleteObjects', url: 'https://docs.aws.amazon.com/AmazonS3/latest/API/API_DeleteObjects.html', supports: 'One DeleteObjects request can delete up to 1,000 keys.' },
    { title: 'Amazon DynamoDB docs: Time to Live', url: 'https://docs.aws.amazon.com/amazondynamodb/latest/developerguide/TTL.html', supports: 'DynamoDB deletes expired items typically within a few days of expiry, so reads need their own expiry check.' },
    { title: 'Amazon S3 docs: Data consistency model (Welcome)', url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/Welcome.html', supports: 'S3 gives strong read-after-write consistency for PUT and DELETE of objects, including new objects.' },
    { title: 'Amazon S3 docs: Optimizing performance', url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/optimizing-performance.html', supports: 'S3 request rates scale per partitioned prefix, a sudden high rate on a quiet prefix can return 503 Slow Down, and spreading keys over prefixes (for example a hash character) helps.' },
    { title: 'Amazon S3 storage classes', url: 'https://aws.amazon.com/s3/storage-classes/', supports: 'S3 is designed for 99.999999999% (11 nines) durability.' },
    { title: 'WHATWG Fetch Standard', url: 'https://fetch.spec.whatwg.org/', supports: 'The X-Content-Type-Options: nosniff header makes browsers block a response whose declared type does not match how it is used instead of sniffing.' },
    { title: 'RFC 5861: HTTP Cache-Control Extensions for Stale Content', url: 'https://www.rfc-editor.org/rfc/rfc5861.html', supports: 'stale-if-error lets a cache serve a stale response when the origin returns errors.' },
    { title: 'RFC 9110: HTTP Semantics', url: 'https://www.rfc-editor.org/rfc/rfc9110.html', supports: 'Status codes 410 Gone, 413 Content Too Large and 422 Unprocessable Content have the meanings the API uses.' },
    { title: 'GitHub docs: About secret scanning', url: 'https://docs.github.com/en/code-security/secret-scanning/introduction/about-secret-scanning', supports: 'Service providers in the partner program are notified of leaked secrets so they can act, for example by revoking the credential; rotating the credential is the primary remediation.' },
    { title: 'Apache Hadoop: HDFS Architecture', url: 'https://hadoop.apache.org/docs/stable/hadoop-project-dist/hdfs/HdfsDesign.html', supports: 'HDFS is tuned for very large files and designed for tens of millions of files per instance.' },
    { title: 'Amazon S3 docs: Expiring objects (lifecycle)', url: 'https://docs.aws.amazon.com/AmazonS3/latest/userguide/lifecycle-expire-general-considerations.html', supports: 'S3 lifecycle expiration is configured in days after creation, rules can filter by key prefix or object tags, and noncurrent versions in a versioned bucket can be expired separately.' }
  ],
  checked: '2026-12-15',
  viz: ["estimation-calculator"]
});
