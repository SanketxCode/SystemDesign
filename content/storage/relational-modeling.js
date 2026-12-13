SDH.addTopic({
  id: "relational-modeling",
  track: "storage",
  kind: "concept",
  title: "Relational Modeling & Normalization",
  subtitle: "Store each fact once, then deliberately copy it where the read path demands speed.",
  level: 1,
  minutes: 27,
  importance: 2,
  tags: ["sql", "normalization", "schema-design", "denormalization"],
  prereqs: ["sql-vs-nosql"],
  related: ["indexing", "transactions-acid", "nosql-types", "sharding-partitioning"],
  summary: "Normalization is the discipline of storing every fact in exactly one place so updates cannot contradict themselves. This topic walks through keys, anomalies, 1NF to BCNF with a tiny worked schema, and then the pragmatic art of denormalizing for read-heavy paths.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: one fact, one home",
      blocks: [
        { t: "p", text: "Picture a spreadsheet that a bookshop uses to track sales. Each row is a sale: order number, customer name, customer city, book title, book author, author birth year, price, quantity. It looks convenient, everything is in one place. Then reality arrives. Asha moves from Pune to Mumbai, and she has 40 rows. You update 39 of them and miss one. Now the sheet says Asha lives in two cities. A book is withdrawn and the last sale of it is deleted, and the author's birth year vanishes with the row. A new author signs with the shop but has no sales yet, so there is nowhere to record them." },
        { t: "p", text: "These three failures have names: the **update anomaly** (a fact stored in many places drifts), the **delete anomaly** (removing one fact accidentally removes another), and the **insert anomaly** (you cannot record a fact without an unrelated one). Normalization is the systematic cure. Its slogan: **every non-key fact should depend on the key, the whole key, and nothing but the key.** Put each fact in one home, and refer to it by key from everywhere else." },
        { t: "callout", kind: "analogy", title: "Contacts app", text: "Your phone does not store a friend's phone number inside every message thread. Threads point to a contact; the contact holds the number. Change it once and every thread is right. That pointer is a foreign key, and the contact card is a normalized table." },
        { t: "p", text: "Normalization is the default way to model data in a relational database ([[sql-vs-nosql]]). Denormalization, the deliberate reintroduction of duplicates, is an optimization you apply after you know your read paths. Beginners often do it in the opposite order, and pay for it with data corruption." }
      ]
    },
    {
      id: "keys",
      title: "Keys and relationships: the vocabulary",
      blocks: [
        { t: "list", items: [
          "**Primary key (PK):** a column or set of columns that uniquely identifies a row. It is never NULL and never changes. Prefer a **surrogate key** (an integer or UUID with no business meaning, see [[id-generation]]) for entities, because natural keys such as email or phone change.",
          "**Candidate key:** any minimal set of columns that could serve as the PK. If `users` has both `id` and a unique `email`, both are candidate keys.",
          "**Foreign key (FK):** a column that references another table's key. The database can enforce that the referenced row exists (`REFERENCES`) and decide what happens on delete (`CASCADE`, `RESTRICT`, `SET NULL`).",
          "**Functional dependency (FD):** column B depends on column A if knowing A determines B. `book_id -> title`. Normal forms are rules about which FDs are allowed.",
          "**Cardinality:** one-to-one (user and profile), one-to-many (customer and orders), many-to-many (students and courses, which needs a **junction table**)."
        ] },
        { t: "code", lang: "sql", code: "-- one-to-many: a customer has many orders\nCREATE TABLE orders (\n  id          BIGINT PRIMARY KEY,\n  customer_id BIGINT NOT NULL REFERENCES customers(id) ON DELETE RESTRICT,\n  placed_at   TIMESTAMPTZ NOT NULL DEFAULT now()\n);\n\n-- many-to-many: books have many authors, authors have many books\nCREATE TABLE book_authors (\n  book_id   BIGINT REFERENCES books(id),\n  author_id BIGINT REFERENCES authors(id),\n  PRIMARY KEY (book_id, author_id)   -- composite key prevents duplicate links\n);", caption: "A junction table turns many-to-many into two one-to-many relationships." }
      ]
    },
    {
      id: "how-it-works",
      title: "The normal forms, with one running example",
      blocks: [
        { t: "p", text: "We will normalize the bookshop sheet step by step. The raw table, called `sales_sheet`, has the key (`order_id`, `book_id`) because one order can contain several books." },
        { t: "table", head: ["order_id", "book_id", "customer", "customer_city", "title", "author", "author_born", "price", "qty"], rows: [
          ["1", "B1", "Asha", "Pune", "Dune", "Herbert", "1920", "300", "1"],
          ["1", "B2", "Asha", "Pune", "Emma", "Austen", "1775", "200", "2"],
          ["2", "B1", "Ravi", "Delhi", "Dune", "Herbert", "1920", "300", "1"],
          ["3", "B3", "Asha", "Pune", "Persuasion", "Austen", "1775", "250", "1"]
        ], caption: "Unnormalized: Asha, Dune and Austen each appear several times." },
        { t: "h", text: "First normal form (1NF): atomic values, no repeating groups" },
        { t: "p", text: "Every cell holds a single value, and rows are unique. A column like `books = \"Dune, Emma\"` violates 1NF: you cannot index, join or constrain individual books. The fix is one row per (order, book), which the table above already does. 1NF also rules out numbered column hacks such as `book1`, `book2`, `book3`." },
        { t: "h", text: "Second normal form (2NF): no partial dependence on part of a composite key" },
        { t: "p", text: "The key is (`order_id`, `book_id`). But `customer` and `customer_city` depend only on `order_id`, and `title`, `author`, `price` depend only on `book_id`. Those are **partial dependencies**: facts about the order are repeated for every book in it, facts about the book are repeated for every order containing it. Split by the part of the key each fact depends on." },
        { t: "code", lang: "text", code: "orders(order_id PK, customer, customer_city)\nbooks(book_id PK, title, author, author_born, price)\norder_items(order_id FK, book_id FK, qty, PK(order_id, book_id))", caption: "After 2NF. Note: qty depends on the whole key, so it stays in order_items." },
        { t: "h", text: "Third normal form (3NF): no transitive dependencies" },
        { t: "p", text: "In `orders`, `customer_city` depends on `customer`, which depends on `order_id`. The city is a fact about the customer, not the order. In `books`, `author_born` depends on `author`, a fact about the author. These are **transitive dependencies** (non-key depends on non-key). Extract entities." },
        { t: "code", lang: "text", code: "customers(customer_id PK, name, city)\norders(order_id PK, customer_id FK, placed_at)\nauthors(author_id PK, name, born)\nbooks(book_id PK, title, author_id FK, price)\norder_items(order_id FK, book_id FK, qty, unit_price, PK(order_id, book_id))", caption: "3NF. Asha's city lives in exactly one row. (A real book can have many authors; we use one to keep the example small.)" },
        { t: "p", text: "Notice we added `unit_price` to `order_items`. That is not a violation: the price of a book **at the time of purchase** is a different fact from the book's current price. Forgetting this distinction is a classic bug that rewrites history when a price changes. Normalization asks \"is this the same fact?\", and the answer here is no." },
        { t: "h", text: "Boyce-Codd normal form (BCNF): every determinant is a candidate key" },
        { t: "p", text: "BCNF is a slightly stricter 3NF. Suppose a university rule says each instructor teaches exactly one course, and a student takes a course with one of its instructors. Table `enrollment(student, course, instructor)` has key (`student`, `course`), but `instructor -> course`. The determinant `instructor` is not a candidate key, so `course` is repeated for each student of that instructor. 3NF can tolerate this because `course` is part of a candidate key; BCNF does not. Fix: `teaches(instructor PK, course)` and `enrollment(student, instructor)`. In practice, tables in 3NF are almost always in BCNF. Know the definition, and know that the subtle cases arise with overlapping composite keys." },
        { t: "diagram", dir: "LR", caption: "The normalized bookshop schema. Arrows are foreign keys pointing at the single home of each fact.", nodes: [
          { id: "cust", label: "customers", kind: "db", sub: "id, name, city" },
          { id: "ord", label: "orders", kind: "db", sub: "id, customer_id, placed_at" },
          { id: "oi", label: "order_items", kind: "db", sub: "order_id, book_id, qty, unit_price" },
          { id: "book", label: "books", kind: "db", sub: "id, title, author_id, price" },
          { id: "auth", label: "authors", kind: "db", sub: "id, name, born" }
        ], edges: [
          { from: "ord", to: "cust", label: "customer_id" }, { from: "oi", to: "ord", label: "order_id" },
          { from: "oi", to: "book", label: "book_id" }, { from: "book", to: "auth", label: "author_id" }
        ] },
        { t: "callout", kind: "tip", title: "A memory aid", text: "1NF: the key. 2NF: the whole key. 3NF: and nothing but the key. (so help me Codd.) If you can say, for each non-key column, which key identifies it and why, you are in 3NF." },
        { t: "p", text: "Higher forms (4NF, 5NF) deal with independent multi-valued facts and join dependencies. They matter in academic design and rarely in interviews. Know that 4NF would split `employee_skills` and `employee_languages` into separate tables instead of one table with their cross product." }
      ]
    },
    {
      id: "variants",
      title: "Denormalization: breaking the rules on purpose",
      blocks: [
        { t: "p", text: "A normalized schema answers \"what is true?\" without contradiction, but reading it often requires joins. For a page that must show an order with customer name, book titles and author names, that is four joins. At moderate scale with proper indexes ([[indexing]]) this is fine: databases are very good at joins. Denormalize only when you have **measured** that a read path is too slow or too expensive, and you can describe how the duplicate will stay correct." },
        { t: "h", text: "Common denormalization techniques" },
        { t: "list", items: [
          "**Copy a column into the child table.** Store `customer_name` on `orders` so the order list needs no join. Appropriate when the copy should be a historical snapshot (name on an invoice), risky when it should track the current value.",
          "**Precomputed aggregates.** Keep `order_total_cents` on the order, `follower_count` on the user, `review_count` and `avg_rating` on the product. Maintain them in the same transaction as the change, or with triggers, or asynchronously via events.",
          "**Summary or rollup tables.** A `daily_sales(day, sku, units, revenue)` table fed by a nightly job or stream replaces a scan of billions of rows for dashboards.",
          "**Materialized views.** The database stores the result of a query and you refresh it (`REFRESH MATERIALIZED VIEW` in PostgreSQL). Simple, but refresh is a batch operation and PostgreSQL does not update it incrementally.",
          "**JSON columns.** Embed a nested, read-together structure (shipping address snapshot, variable product attributes) in a JSONB column, keeping the rest relational.",
          "**Read models / CQRS.** Maintain a separate, query-shaped store updated from events ([[cqrs]]). This is denormalization at architecture scale."
        ] },
        { t: "code", lang: "sql", code: "-- denormalized counter kept correct in the same transaction\nBEGIN;\n  INSERT INTO reviews (product_id, user_id, stars) VALUES (42, 7, 5);\n  UPDATE products\n     SET review_count = review_count + 1,\n         rating_sum   = rating_sum + 5\n   WHERE id = 42;          -- avg_rating = rating_sum / review_count at read time\nCOMMIT;", caption: "Store sum and count instead of the average, because averages cannot be updated incrementally without both." },
        { t: "diagram", dir: "LR", caption: "One write path keeps a denormalized read model in sync. The reconciliation job is the safety net for drift.", nodes: [
          { id: "app", label: "Application", kind: "service" },
          { id: "truth", label: "Normalized tables", kind: "db", sub: "source of truth" },
          { id: "tx", label: "Same transaction", kind: "worker", sub: "counters, copies" },
          { id: "read", label: "Read model / cache", kind: "cache", sub: "denormalized" },
          { id: "recon", label: "Reconciliation job", kind: "cron", sub: "recompute from truth" }
        ], edges: [
          { from: "app", to: "truth", label: "write" }, { from: "truth", to: "tx" }, { from: "tx", to: "read", label: "update copies" },
          { from: "recon", to: "truth", label: "scan", dashed: true }, { from: "recon", to: "read", label: "repair", dashed: true }, { from: "app", to: "read", label: "fast reads" }
        ] },
        { t: "compare", title: "Normalized vs denormalized", items: [
          { name: "Normalized (3NF)", pros: ["One home per fact, no update anomalies", "Small rows, efficient writes and storage", "Flexible: any new query is a join away"], cons: ["Reads need joins, which cost CPU and I/O at large scale", "Many tables for one logical page", "Sharding makes joins across shards hard"], useWhen: "System of record, write-heavy or correctness-critical paths, early-stage products." },
          { name: "Denormalized", pros: ["Reads are one lookup or one scan", "Predictable latency, easy to cache and shard", "Matches how the UI asks for data"], cons: ["Duplicates must be kept in sync", "Writes touch more places and may need transactions", "Hard to change when the read pattern changes"], useWhen: "Proven hot read paths, read-to-write ratios of 100:1 or more, and any store without joins ([[nosql-types]])." }
        ] },
        { t: "callout", kind: "sde2", title: "Who owns the truth?", text: "For every duplicated fact, be able to say which copy is authoritative and how a divergence is detected and repaired. A nightly reconciliation job that recomputes `follower_count` from the `follows` table is a standard safety net." }
      ]
    },
    {
      id: "design-walkthrough",
      title: "A worked design: a small ride-booking schema",
      blocks: [
        { t: "p", text: "Interviewers love asking for a quick schema. Here is a disciplined path using a ride-booking app, which also previews the case study in the HLD track." },
        { t: "steps", items: [
          { title: "1. List entities and verbs", text: "Nouns: rider, driver, vehicle, trip, payment. Verbs: request a trip, accept it, complete it, pay for it. Verbs hint at tables with status columns and at transactions." },
          { title: "2. Assign keys and relationships", text: "A rider has many trips, a driver has many trips, a trip has one payment (one-to-one or one-to-many for retries). A driver has one active vehicle at a time but many over history, so use a `driver_vehicles` junction with a validity range." },
          { title: "3. Normalize to 3NF", text: "Facts about the driver (name, licence) live in `drivers`. The fare breakdown is a fact about the trip. The vehicle model belongs to `vehicles`, not `trips`." },
          { title: "4. Decide what is a snapshot", text: "A trip stores `fare_cents`, `currency` and `pickup_address` as of the trip. These are historical facts and are copied, not joined from live tables." },
          { title: "5. Add constraints", text: "`CHECK (status IN ('requested','accepted','in_progress','completed','cancelled'))`, a unique partial index so a driver has at most one active trip, `NOT NULL` where required. Let the database reject bad data so no buggy service can write it." },
          { title: "6. Index for the queries", text: "(`rider_id`, `requested_at DESC`) for trip history, (`driver_id`, `status`) for active trip, and a spatial or geohash index for nearby drivers ([[geospatial-indexing]])." }
        ] },
        { t: "code", lang: "sql", code: "CREATE TABLE trips (\n  id            BIGINT PRIMARY KEY,\n  rider_id      BIGINT NOT NULL REFERENCES riders(id),\n  driver_id     BIGINT REFERENCES drivers(id),\n  status        TEXT   NOT NULL CHECK (status IN ('requested','accepted','in_progress','completed','cancelled')),\n  fare_cents    INT,\n  currency      CHAR(3),\n  requested_at  TIMESTAMPTZ NOT NULL DEFAULT now()\n);\n-- at most one in-flight trip per driver, enforced by the database\nCREATE UNIQUE INDEX one_active_trip_per_driver\n  ON trips (driver_id) WHERE status IN ('accepted','in_progress');\nCREATE INDEX trips_by_rider ON trips (rider_id, requested_at DESC);", caption: "Constraints and a partial unique index encode business rules where they cannot be bypassed." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs and when the model bends",
      blocks: [
        { t: "list", items: [
          "**Joins cost, but less than folklore says.** A join on indexed keys is typically a handful of index lookups. A five-table join for a page is routine on a single node. The pain starts when tables are sharded across machines ([[sharding-partitioning]]) and a join becomes a network operation.",
          "**Normalization helps write throughput.** Narrow rows mean small updates, and a changed fact touches one row. Denormalization shifts cost to writes and to the work of keeping copies in sync.",
          "**Surrogate vs natural keys.** Surrogate keys are stable and compact, but they do not prevent duplicates by themselves. Add a `UNIQUE` constraint on the natural identifier (email, SKU).",
          "**Soft deletes** (`deleted_at`) preserve history but infect every query and unique constraint. Use a partial unique index (`WHERE deleted_at IS NULL`), or archive to another table.",
          "**EAV (entity-attribute-value)** tables give flexible attributes but destroy typing, constraints and query performance. Prefer JSONB for variable attributes.",
          "**Enum and lookup tables.** A small lookup table with a foreign key is safer than free text, and easier to extend than a database ENUM type, which is awkward to alter in some engines."
        ] },
        { t: "callout", kind: "warn", title: "Schema migrations at scale", text: "Adding a nullable column is cheap in PostgreSQL. Rewriting a column type or adding a column with a volatile default on a billion-row table can lock or rewrite everything. Use expand/contract: add the new column, dual write, backfill in batches, switch reads, drop the old one. Online schema change tools exist for MySQL (gh-ost, pt-online-schema-change)." },
        { t: "p", text: "Normalization also interacts with [[transactions-acid]]. Because a normalized change often touches several tables (insert an order, decrement stock, write a payment), you rely on transactions to keep the pieces consistent. A denormalized, single-document write can avoid that need, which is one reason document stores are attractive for aggregates that are always read and written together." }
      ]
    },
    {
      id: "real-world",
      title: "How real systems model and bend the rules",
      blocks: [
        { t: "list", items: [
          "**PostgreSQL JSONB** lets a relational schema hold semi-structured attributes with GIN indexes, which is the usual compromise for product catalogues.",
          "**Counters and aggregates:** large products keep like counts, follower counts and unread counts as stored columns or in Redis, reconciled by background jobs. Recomputing `COUNT(*)` on every page view does not scale.",
          "**Star schemas in warehouses.** Analytics systems deliberately denormalize into a wide fact table and small dimension tables because scans, not point updates, dominate ([[olap-data-warehouse]]).",
          "**MongoDB and DynamoDB** push you to embed or duplicate by design; the normalization questions reappear as \"embed or reference?\" and \"which copies must I update?\" ([[nosql-types]]).",
          "**Event-sourced and CQRS systems** keep a normalized write model and maintain several denormalized read models, each updated from the event stream ([[event-sourcing]])."
        ] }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview room",
      blocks: [
        { t: "callout", kind: "interview", title: "The 30-second answer", text: "\"I start with a normalized schema in third normal form so every fact has one home and updates cannot contradict themselves: entities as tables, foreign keys for relationships, junction tables for many-to-many, constraints in the database. Then I look at the hot read paths. If a page needs five joins and is read a thousand times more than it is written, I denormalize that path on purpose, with a counter or a copied column or a read model, and I say how it is kept in sync and what the reconciliation job is. I snapshot historical facts like price at purchase rather than joining them.\"" },
        { t: "p", text: "In a system design round you rarely draw a full ERD. You sketch the 3-6 core tables with keys and the one or two indexes that make the main queries fast. State your sharding key early if scale is a topic ([[sharding-partitioning]]), because it influences which relationships stay on one shard." },
        { t: "h", text: "Follow-ups" },
        { t: "list", items: [
          "**\"Why not store everything in one table?\"** Anomalies: update, insert, delete. Also wasted storage and wide rows.",
          "**\"When would you denormalize?\"** Measured read bottleneck, high read:write ratio, or a store without joins. State how the copy stays correct.",
          "**\"How do you keep a counter accurate?\"** Same-transaction update, or async event with periodic reconciliation. Discuss hot-row contention on very popular items.",
          "**\"How do you model a many-to-many with attributes?\"** Junction table with extra columns (role, joined_at) and a composite PK.",
          "**\"How would you model a hierarchy such as comments or categories?\"** Adjacency list (`parent_id`) is simplest; recursive CTEs read it. Materialized path or closure table speeds subtree queries."
        ] }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls",
      blocks: [
        { t: "list", items: [
          "**Copying live facts that should be snapshots, or joining facts that should be frozen.** Decide for each duplicate whether it records the past or tracks the present.",
          "**Missing foreign keys \"for performance\".** An FK check is an index lookup. The cost is small, the orphan rows you avoid are large. Many teams drop FKs only at very large scale or when sharding makes them impossible, and compensate with jobs.",
          "**Storing comma-separated lists or JSON arrays when you need to query inside them.** Use a child table.",
          "**Float for money.** Use integer minor units (cents) or `NUMERIC`.",
          "**Timestamps without time zones.** Store UTC in `TIMESTAMPTZ`; convert at the edge.",
          "**Over-normalization.** Splitting a three-line address into five tables because a theory book said so. Normalize facts that change independently or are shared, not every attribute.",
          "**Designing without the queries.** A schema is judged by the queries it must serve. List them first, then check indexes ([[indexing]]).",
          "**Treating the ORM model as the schema.** Check the generated DDL for missing constraints, wide types and absent indexes."
        ] }
      ]
    }
  ],
  takeaways: [
    "Normalization stores each fact once so updates, deletes and inserts cannot create contradictions; 3NF means every non-key column depends on the key, the whole key and nothing but the key.",
    "1NF: atomic values. 2NF: no partial dependence on part of a composite key. 3NF: no non-key depends on another non-key. BCNF: every determinant is a candidate key.",
    "Use surrogate primary keys plus unique constraints on natural identifiers; enforce relationships with foreign keys and rules with CHECK and partial unique indexes.",
    "Historical facts (price at purchase, address on an invoice) are snapshots and are deliberately copied, not joined.",
    "Denormalize only after measuring a hot read path, and always define which copy is authoritative and how drift is repaired.",
    "Counters are stored as sum and count, updated in the same transaction or reconciled asynchronously.",
    "Joins are cheap on one node and expensive across shards, which is why sharded and NoSQL systems push you toward denormalized, query-shaped data."
  ],
  interviewQuestions: [
    { q: "Design the schema for a library system and explain how you would normalize it.", level: "SDE-2", hint: "Start with entities and cardinalities, then check each column against its key.", answer: ["Entities: members, books (titles), copies, authors, loans, holds.", "Many-to-many books-authors via junction table; one title has many physical copies.", "Loan references copy and member, with due_date and returned_at; constraint of at most one open loan per copy via a partial unique index.", "Show 3NF reasoning: member address in members, not loans.", "Name indexes for member loan history and overdue scans."] },
    { q: "Your product page needs average rating and review count and gets 50k reads/s. Reviews are written 20 per second. How do you serve it?", level: "SDE-2", hint: "Reads dwarf writes: precompute.", answer: ["Compute COUNT and AVG on read would scan reviews, too slow.", "Store review_count and rating_sum on the product row, updated in the same transaction as the review insert.", "Under contention on hot products, batch updates or use an async aggregator fed by events.", "Cache the product page ([[cache-strategies]]), and run a periodic reconciliation from the reviews table.", "State the staleness the product can tolerate."] },
    { q: "Explain 2NF and 3NF to a junior engineer using an example.", level: "SDE-2", hint: "Use a table where customer city is repeated on every order row.", answer: ["2NF removes facts that depend on only part of a composite key (book title in an order-item row).", "3NF removes facts that depend on another non-key column (customer city via customer).", "Both fix update, delete and insert anomalies.", "Resulting design: customers, orders, order_items, books, with FKs.", "Mention snapshot columns as an intentional exception."] },
    { q: "When is a foreign key a bad idea?", level: "SDE-2", hint: "Think about sharding and write-hot tables.", answer: ["Default is to use them: they prevent orphans and document relationships.", "Across shards or services the database cannot enforce them, so integrity moves to application logic and reconciliation.", "On extremely write-heavy tables the extra lookups and locks on parent rows can contend; some teams drop them with eyes open.", "Never drop silently: add periodic orphan checks."] }
  ],
  quiz: [
    { q: "A table order_items has key (order_id, book_id) and also stores book_title. Which normal form does it violate, and why?", options: ["1NF, because book_title is text", "2NF, because book_title depends only on book_id, part of the composite key", "3NF only, because book_title depends on another non-key column", "None, because the table has a primary key"], answer: 1, explain: "book_title is determined by book_id alone, which is part of the composite key: a partial dependency, violating 2NF. 3NF concerns non-key to non-key dependencies, and having a primary key does not guarantee any normal form." },
    { q: "Asha's order was placed at price 300. The catalogue price later changes to 350. Why should order_items have its own unit_price column even though books.price exists?", options: ["Because it is a different fact: the price at purchase time, which must not change when the catalogue changes", "Because 3NF requires every table to have a price", "To avoid creating an index on books", "Because joins are not allowed in order queries"], answer: 0, explain: "The purchase price is historical data. Joining to the live price would rewrite history for old orders. This is a deliberate snapshot, not a normalization violation." },
    { q: "A product has 2M reviews and its page shows the average rating. Which approach scales for 50k reads/s?", options: ["SELECT AVG(stars) FROM reviews WHERE product_id = ? on every request", "Store avg_rating only and recompute it as (avg + new)/2", "Store rating_sum and review_count on the product, update them with each review, and reconcile periodically", "Store all reviews in one JSON array on the product row"], answer: 2, explain: "Aggregates must be maintained incrementally. Sum and count compose exactly; (avg + new)/2 is mathematically wrong, scanning on every read is too slow, and a giant JSON array makes every write rewrite the row." },
    { q: "Each instructor teaches exactly one course (a course may have several instructors), and enrollment(student, course, instructor) has key (student, course). What is wrong?", options: ["Nothing, it is in 3NF so it is fine in every respect", "It violates 1NF because instructor is repeated", "The key should be (student, instructor, course)", "instructor determines course but instructor is not a candidate key, which violates BCNF and repeats course data"], answer: 3, explain: "This is the textbook BCNF case: the determinant instructor is not a candidate key. 3NF allows it because course is part of a candidate key, but BCNF requires splitting into teaches(instructor, course) and enrollment(student, instructor)." },
    { q: "Why do sharded systems tend to push you toward denormalized models?", options: ["Foreign keys are slower on sharded databases", "Joins across shards require network round trips and are expensive or unsupported, so related data is stored together on one shard", "Sharding forbids normalized tables", "Normalized tables cannot be replicated"], answer: 1, explain: "Cross-shard joins become scatter-gather network operations. Co-locating or duplicating related data on the shard that serves the query avoids them. Normalized tables can still be sharded, but queries should stay within a shard." },
    { q: "A teammate stores tags as the string 'red,green,blue' in a column on posts. What is the main practical problem?", options: ["It uses too much disk", "VARCHAR columns cannot hold commas", "You cannot index or constrain individual tags, and queries like 'posts tagged green' need string matching or a full scan", "It violates 3NF specifically"], answer: 2, explain: "It violates 1NF (non-atomic values). The practical effect is that tag lookups cannot use a normal index. A post_tags junction table with an index on tag fixes it." }
  ],
  flashcards: [
    { front: "Update, delete and insert anomalies", back: "Problems caused by storing a fact in more than one place: copies drift on update, deleting one fact removes another, and you cannot record one fact without an unrelated one." },
    { front: "1NF", back: "Every cell is a single atomic value, no repeating column groups, rows are unique." },
    { front: "2NF", back: "In 1NF and no non-key column depends on only part of a composite primary key." },
    { front: "3NF", back: "In 2NF and no non-key column depends on another non-key column (no transitive dependencies)." },
    { front: "BCNF", back: "For every functional dependency X -> Y, X must be a candidate key. A stricter version of 3NF." },
    { front: "Surrogate key vs natural key", back: "A surrogate key is a meaningless generated id; a natural key is a real-world identifier like email. Use surrogate PKs plus UNIQUE on the natural key." },
    { front: "Junction table", back: "A table with two foreign keys (and often a composite PK) that models a many-to-many relationship." },
    { front: "When to denormalize", back: "After measuring a hot read path, usually with a high read:write ratio, and only with a plan for keeping the copies correct." },
    { front: "Why store sum and count instead of average?", back: "Averages cannot be updated incrementally without both parts; sum and count update exactly with each new value." },
    { front: "Snapshot column", back: "A deliberate copy of a fact as of a moment in time (price at purchase, shipping address on an order) that must not change when the source changes." }
  ],
  resources: [
    { title: "Use The Index, Luke: Join operations and schema thinking", url: "https://use-the-index-luke.com/", type: "article", author: "Markus Winand", why: "Teaches how schema and indexes meet the query planner, the practical side of modeling.", free: true },
    { title: "PostgreSQL documentation: Constraints", url: "https://www.postgresql.org/docs/current/ddl-constraints.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Reference for CHECK, UNIQUE, foreign keys and exclusion constraints you should lean on.", free: true },
    { title: "Designing Data-Intensive Applications, chapter 2: Data Models", url: "https://dataintensive.net", type: "book", author: "Martin Kleppmann", why: "Explains relational vs document modeling and when each wins.", free: false },
    { title: "MongoDB: Data modeling introduction", url: "https://www.mongodb.com/docs/manual/data-modeling/", type: "docs", author: "MongoDB", why: "See the same normalize-or-embed question answered from the document side.", free: true }
  ],
  viz: []
});
