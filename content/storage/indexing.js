SDH.addTopic({
  id: "indexing",
  track: "storage",
  kind: "concept",
  title: "Database Indexing",
  subtitle: "How a sorted, shallow tree turns a 100-million-row scan into four page reads, and what it costs you on every write.",
  level: 1,
  minutes: 32,
  importance: 3,
  tags: ["indexing", "b-tree", "query-optimization", "sql", "performance"],
  prereqs: ["sql-vs-nosql"],
  related: ["b-tree-vs-lsm", "relational-modeling", "transactions-acid", "sharding-partitioning", "geospatial-indexing"],
  summary: "An index is a separate, sorted data structure, almost always a B+tree, that lets the database find rows without reading the whole table. This topic covers the mechanics, clustered vs secondary indexes, composite and covering indexes, how to read an EXPLAIN plan, and the write and space cost that makes indexing a trade-off rather than a free win.",
  sections: [
    {
      id: "intuition",
      title: "The intuition: the index at the back of a book",
      blocks: [
        { t: "p", text: "You want every mention of \"quorum\" in a 900-page textbook. Without an index you read all 900 pages. With the index at the back, which is a sorted list of terms with page numbers, you binary-search an alphabetical list and jump straight to pages 212 and 530. The index is **extra material** that must be maintained: if the author adds a chapter, the index must be updated or it lies. And it is only useful for the exact way it is sorted: an alphabetical term index cannot answer \"which pages are longer than a screenful of code?\"." },
        { t: "p", text: "A database table without an index is a **heap**: rows stored in arrival order. `SELECT * FROM users WHERE email = 'a@x.com'` forces a **sequential scan** of every row. On 100 million rows of 200 bytes that is 20 GB of reading for one answer. An index on `email` finds the row by reading about four small pages. That difference, milliseconds against minutes, is why \"add the right index\" is the most common fix in production performance tickets and the most common topic in database interview rounds." },
        { t: "callout", kind: "analogy", title: "Cost of the index is paid on every write", text: "The book's author must update the index every time the text changes. The same is true here: every INSERT, UPDATE of an indexed column and DELETE must also modify every index on the table. Indexes make reads fast by making writes slower and using disk and memory. The craft is choosing the few indexes that pay for themselves." }
      ]
    },
    {
      id: "how-it-works",
      title: "How a B+tree index works",
      blocks: [
        { t: "p", text: "Nearly every relational database uses a **B+tree** for its default index (PostgreSQL's `btree`, InnoDB's clustered and secondary indexes, SQL Server, Oracle). The structure is a balanced, shallow, wide tree of fixed-size **pages** (also called blocks), each typically 8 KB in PostgreSQL and 16 KB in InnoDB." },
        { t: "list", items: [
          "**Leaf pages** hold the sorted index keys and a pointer to the row (or the row itself, in a clustered index). Leaves are linked left to right, so a range scan finds the first key and then walks along the leaves.",
          "**Internal pages** hold separator keys and child pointers. Each internal page has hundreds of children, so the tree is very shallow.",
          "**The root** is a single page. A lookup starts there and picks one child at each level using binary search within the page.",
          "**The tree stays balanced.** When a page fills, it **splits** into two and pushes a separator key up. A split can cascade to the root, which makes the tree one level taller. Every leaf is always at the same depth, so every lookup costs the same."
        ] },
        { t: "h", text: "Page math: why depth is tiny" },
        { t: "calc", title: "How many levels for 100 million rows?", lines: [
          { label: "Page size", expr: "8 KB", result: "8192 bytes" },
          { label: "Index entry in an internal page (8-byte key + 8-byte pointer + overhead)", expr: "about 20 bytes", result: "20 B" },
          { label: "Fan-out (children per internal page, optimistic)", expr: "8192 / 20", result: "about 400" },
          { label: "Leaf entries per page (key + row pointer)", expr: "similar", result: "about 400" },
          { label: "Rows reachable with 1 level (leaf only)", expr: "400", result: "400" },
          { label: "2 levels", expr: "400 x 400", result: "160,000" },
          { label: "3 levels", expr: "400^3", result: "64,000,000" },
          { label: "4 levels", expr: "400^4", result: "25.6 billion" }
        ], note: "100M rows need 4 levels, so a lookup touches at most 4 pages. With 100M rows there are about 250,000 leaf pages but only about 630 internal pages (1 root, 2 below it, then 625), roughly 5 MB, which stays in the buffer cache. So a point lookup is typically one disk read for the leaf plus one to fetch the table row. Real fan-out is lower once you account for page fill factor (often about 70 percent after random inserts), but the order of magnitude holds: logarithm base hundreds." },
        { t: "diagram", dir: "TB", caption: "A B+tree on user_id. A search for 4217 reads root, one internal page and one leaf. Leaves are chained for range scans.", nodes: [
          { id: "root", label: "Root page", kind: "db", sub: "[ 3000 | 6000 ]" },
          { id: "i1", label: "Internal 1", kind: "db", sub: "[ 1000 | 2000 ]" },
          { id: "i2", label: "Internal 2", kind: "db", sub: "[ 4000 | 5000 ]" },
          { id: "i3", label: "Internal 3", kind: "db", sub: "[ 7000 | 8000 ]" },
          { id: "l1", label: "Leaf 4000-4999", kind: "storage", sub: "4217 -> row ptr" },
          { id: "l2", label: "Leaf 5000-5999", kind: "storage", sub: "next leaf" }
        ], edges: [
          { from: "root", to: "i1", label: "< 3000" }, { from: "root", to: "i2", label: "3000-5999" }, { from: "root", to: "i3", label: ">= 6000" },
          { from: "i2", to: "l1", label: "4000-4999" }, { from: "i2", to: "l2" }, { from: "l1", to: "l2", label: "sibling link", dashed: true }
        ] },
        { t: "viz", id: "index-scan-cost", caption: "Change the table size and the fraction of rows matched, and watch when an index scan stops beating a sequential scan." },
        { t: "h", text: "Point lookups, ranges and sorting" },
        { t: "p", text: "A B+tree answers `=`, `<`, `>`, `BETWEEN`, prefix `LIKE 'abc%'`, `ORDER BY` and `MIN/MAX` on the indexed column, because everything is sorted. It cannot help with `LIKE '%abc'` (no sorted prefix), arithmetic on the column (`WHERE price * 2 > 100`), or most functions (`WHERE lower(email) = ...`) unless you index that exact expression. Rule of thumb: **the indexed column must appear bare on one side of the comparison**." }
      ]
    },
    {
      id: "clustered",
      title: "Clustered vs secondary indexes",
      blocks: [
        { t: "p", text: "Where does the actual row live? There are two designs, and they change the cost of every query." },
        { t: "h", text: "InnoDB (MySQL): the table is the primary-key index" },
        { t: "p", text: "In InnoDB the table data **is** a B+tree keyed by the primary key: the leaf pages contain the full rows. This is a **clustered index**. Rows with nearby primary keys are physically adjacent, so range scans on the PK are fast. A **secondary index** has its own B+tree whose leaves store the indexed column plus the **primary key** of the row. A lookup through a secondary index therefore does two tree searches: one in the secondary index to find the PK, and one in the clustered index to fetch the row (a \"bookmark lookup\")." },
        { t: "p", text: "Consequences. Choose a compact, monotonically increasing PK: a 16-byte random UUID as PK makes every secondary index larger (each entry carries the PK) and scatters inserts across the tree, causing page splits and poor cache behaviour. A sequential `BIGINT` appends at the right edge of the tree. This is one reason time-ordered ids such as ULID or Snowflake ([[id-generation]]) are popular." },
        { t: "h", text: "PostgreSQL: heap plus separate indexes" },
        { t: "p", text: "PostgreSQL stores rows in an unordered **heap** and every index, including the primary key's, is a secondary structure whose leaf entries point to the row's physical location, a tuple id (page number and slot). A lookup is one index search plus one heap fetch. PostgreSQL has a `CLUSTER` command that reorders the heap once by an index, but it is not maintained as new rows arrive. Because updates create new row versions ([[isolation-levels-mvcc]]), PostgreSQL can skip updating indexes for updates that touch no indexed column and fit on the same page (HOT updates)." },
        { t: "table", head: ["", "InnoDB (MySQL)", "PostgreSQL"], rows: [
          ["Row storage", "In the primary-key B+tree (clustered)", "Unordered heap"],
          ["Secondary index leaf holds", "Primary key value", "Physical tuple location (ctid)"],
          ["Secondary lookup cost", "Secondary tree + clustered tree", "Index tree + heap page fetch"],
          ["PK choice matters", "A lot: bloats every secondary index", "Less: indexes hold ctid, not the PK"],
          ["Range scan on PK", "Sequential leaf walk, rows right there", "Index walk, then heap fetches (can be random)"]
        ], caption: "Same B+tree idea, different placement of the row." }
      ]
    },
    {
      id: "composite",
      title: "Composite, covering, partial and expression indexes",
      blocks: [
        { t: "h", text: "Composite indexes and the leftmost-prefix rule" },
        { t: "p", text: "An index on (`country`, `city`, `created_at`) is one tree sorted by country, then by city within country, then by created_at within city, like a phone book sorted by surname then first name. It serves any query that fixes a **leftmost prefix** of the columns: `country`, or `country, city`, or all three. It does **not** help a query on `city` alone, just as a phone book sorted by surname does not help find everyone named Priya. (PostgreSQL 18 and MySQL 8 can sometimes \"skip scan\" when the leading column has very few distinct values, but do not design around it.)" },
        { t: "table", head: ["Query predicate", "Uses index (country, city, created_at)?", "Why"], rows: [
          ["WHERE country = 'IN'", "Yes (prefix of length 1)", "Sorted by country first"],
          ["WHERE country = 'IN' AND city = 'Pune'", "Yes (prefix of length 2)", "Narrow range inside the country"],
          ["WHERE country = 'IN' AND created_at > '2025-01-01'", "Partly: country only, then filters created_at", "city is skipped, so created_at is not contiguous"],
          ["WHERE city = 'Pune'", "No (or a full index scan)", "No leftmost column; entries for Pune are scattered"],
          ["WHERE country = 'IN' AND city = 'Pune' ORDER BY created_at", "Yes, and no sort step", "Within one (country, city) the entries are already sorted by created_at"]
        ], caption: "Think of the index as a sorted list of tuples." },
        { t: "callout", kind: "tip", title: "Column order rule of thumb", text: "Put columns tested with **equality** first, then the column used for **range or sort** last. Among equality columns, put the more selective one first only if some queries use it alone; otherwise the order mainly determines which prefixes you can reuse. One composite index often replaces two single-column indexes." },
        { t: "h", text: "Covering indexes and index-only scans" },
        { t: "p", text: "If an index contains every column a query needs, the database never touches the table: an **index-only scan**. The query `SELECT email, created_at FROM users WHERE country = 'IN'` is covered by an index on (`country`, `email`, `created_at`). PostgreSQL 11+ lets you add non-searchable payload columns with `INCLUDE (created_at)`, keeping the key short. In PostgreSQL, index-only scans also need the **visibility map** to show the page is all-visible; heavily updated tables fall back to heap fetches until `VACUUM` runs. In InnoDB, secondary indexes implicitly contain the PK, so a query that needs only indexed columns and the PK is covered." },
        { t: "h", text: "Partial and expression indexes" },
        { t: "code", lang: "sql", code: "-- Partial: index only the rows you query. Tiny index, cheap writes.\nCREATE INDEX orders_open_idx ON orders (customer_id) WHERE status = 'open';\n\n-- Partial unique: uniqueness only among live rows (soft deletes)\nCREATE UNIQUE INDEX users_email_live ON users (email) WHERE deleted_at IS NULL;\n\n-- Expression: serve case-insensitive lookup\nCREATE INDEX users_lower_email_idx ON users (lower(email));\nSELECT * FROM users WHERE lower(email) = 'asha@example.com';   -- must use the same expression", caption: "PostgreSQL syntax. MySQL 8 supports functional indexes; partial indexes are not available in MySQL." },
        { t: "h", text: "Other index types you should recognise" },
        { t: "list", items: [
          "**Hash index:** equality only, no ranges or ordering. Rarely better than B-tree in practice.",
          "**GIN (inverted):** for arrays, JSONB containment and full-text search; maps each element to the rows containing it ([[search-engines]]).",
          "**GiST / R-tree / SP-GiST:** geometric and range data, nearest-neighbour ([[geospatial-indexing]]).",
          "**BRIN:** tiny block-range summaries, excellent for huge append-only tables whose column correlates with physical order, such as a timestamp.",
          "**LSM-based indexes:** Cassandra, RocksDB, and others use a different structure with different trade-offs, see [[b-tree-vs-lsm]].",
          "**Bitmap indexes** exist in warehouses and Oracle for low-cardinality columns ([[olap-data-warehouse]])."
        ] }
      ]
    },
    {
      id: "explain",
      title: "Reading EXPLAIN: proving the index is used",
      blocks: [
        { t: "p", text: "Never guess whether an index helps. Ask the planner. `EXPLAIN` shows the chosen plan with estimated costs, and `EXPLAIN (ANALYZE, BUFFERS)` runs the query and shows actual rows, time and pages read. The numbers below are illustrative PostgreSQL output for a table of 10 million users." },
        { t: "code", lang: "text", code: "EXPLAIN (ANALYZE, BUFFERS) SELECT * FROM users WHERE email = 'asha@example.com';\n\nSeq Scan on users  (cost=0.00..234567.00 rows=1 width=120) (actual time=812.3..812.3 rows=1 loops=1)\n  Filter: (email = 'asha@example.com'::text)\n  Rows Removed by Filter: 9999999\n  Buffers: shared hit=1203 read=122000\nExecution Time: 812.4 ms", caption: "Before: every row was read and discarded. 122,000 pages read." },
        { t: "code", lang: "text", code: "CREATE INDEX users_email_idx ON users (email);\n\nIndex Scan using users_email_idx on users  (cost=0.43..8.45 rows=1 width=120) (actual time=0.03..0.03 rows=1 loops=1)\n  Index Cond: (email = 'asha@example.com'::text)\n  Buffers: shared hit=4\nExecution Time: 0.05 ms", caption: "After: 4 buffers touched (3 index pages plus 1 heap page), about 16000 times faster in this illustration." },
        { t: "h", text: "What to look for" },
        { t: "list", items: [
          "**Node type:** `Seq Scan` (read everything), `Index Scan` (index then heap), `Index Only Scan` (covered), `Bitmap Heap Scan` (collect matching pages from the index, then read them in physical order, used for medium selectivity).",
          "**Estimated vs actual rows:** a large gap means stale statistics. Run `ANALYZE`. Bad estimates cause bad join orders.",
          "**Rows Removed by Filter:** a large number means the index (if any) is not selective for the predicate, or the filter is not in the index condition.",
          "**Buffers read vs hit:** `read` is from disk (or OS cache), `hit` is from the database's buffer cache. Fewer buffers is the real measure of work.",
          "**Sort / Hash nodes:** an explicit `Sort` on a large set suggests an index matching the `ORDER BY` could remove it.",
          "**In MySQL**, `EXPLAIN` columns to read: `type` (const, ref, range, index, ALL), `key` (chosen index), `rows` (estimate), and `Extra` (`Using index` means covered, `Using filesort` means an explicit sort, `Using temporary` is a warning sign)."
        ] },
        { t: "callout", kind: "note", title: "Why the planner sometimes ignores your index", text: "If a query matches a large fraction of the table (a rough rule: more than 5 to 10 percent of rows), reading the whole table sequentially is faster than jumping randomly between index and heap. The planner is not broken, it is using cost estimates built from table statistics. The viz above lets you find that break-even point." }
      ]
    },
    {
      id: "cardinality",
      title: "Cardinality, selectivity and the write cost",
      blocks: [
        { t: "p", text: "**Cardinality** is the number of distinct values in a column. **Selectivity** is the fraction of rows a predicate matches. A `user_id` has high cardinality and a predicate on it is highly selective (one row). A boolean `is_active` has cardinality 2: if 95 percent of users are active, an index on it is useless for `is_active = true` because the planner would read almost the whole table anyway. The exception is the rare side: an index on `is_active = false` is valuable if only 5 percent are inactive, and a **partial index** (`WHERE NOT is_active`) is both smaller and sharper." },
        { t: "h", text: "What each index costs" },
        { t: "calc", title: "Write amplification from indexes", lines: [
          { label: "Table with 1 primary key and 4 secondary indexes", expr: "5 B+trees", result: "5 trees" },
          { label: "One INSERT of one row", expr: "1 heap write + 5 index insertions", result: "about 6 writes" },
          { label: "Each tree write may dirty a leaf page and sometimes split", expr: "and is written to the WAL", result: "more WAL" },
          { label: "UPDATE of an indexed column", expr: "delete + insert in that tree", result: "extra writes" },
          { label: "Space: 4 indexes at about 30 percent of table size each", expr: "table 100 GB", result: "about 220 GB total" }
        ], note: "Illustrative arithmetic. The principle: write cost and storage grow roughly linearly with the number of indexes, and the buffer cache must hold hot index pages as well as hot table pages." },
        { t: "list", items: [
          "**Index only columns you filter, join or sort on in real queries.** Find real queries with `pg_stat_statements` or the MySQL slow log.",
          "**Drop unused and redundant indexes.** An index on (a) is redundant if (a, b) exists. PostgreSQL's `pg_stat_user_indexes.idx_scan = 0` and MySQL's `sys.schema_unused_indexes` find candidates.",
          "**Foreign key columns usually need an index on the child side**, otherwise deleting a parent row scans the child table, and joins from parent to child are slow.",
          "**Bulk loads:** drop or defer secondary indexes, load, then build them; building once in sorted order is far cheaper than inserting row by row.",
          "**Creating an index on a live table:** use `CREATE INDEX CONCURRENTLY` in PostgreSQL, or online DDL in MySQL, so writes are not blocked. Failed concurrent builds leave an `INVALID` index to drop."
        ] }
      ]
    },
    {
      id: "pagination",
      title: "Why OFFSET is slow, and what to do instead",
      blocks: [
        { t: "p", text: "`SELECT * FROM posts ORDER BY created_at DESC LIMIT 20 OFFSET 100000` looks harmless, but the database cannot jump to the 100,001st row. It must walk the index (or sort) and **discard** the first 100,000 rows. Page 1 costs 20 row reads, page 5,000 costs 100,000. The cost is linear in the offset, and deep pages also drift: if a new post arrives while a user is paging, every row shifts by one and the user sees duplicates or skips." },
        { t: "code", lang: "sql", code: "-- Keyset (seek) pagination: remember the last row's sort key, then seek to it.\n-- Needs an index on (created_at DESC, id DESC) and a unique tiebreaker (id).\nSELECT id, title, created_at\nFROM posts\nWHERE (created_at, id) < ('2025-03-02 10:15:00', 98231)\nORDER BY created_at DESC, id DESC\nLIMIT 20;", caption: "The index lets the database seek straight to the cursor position. Cost is about the same for page 1 and page 5,000." },
        { t: "p", text: "Keyset pagination returns the next page's cursor as an opaque token (the encoded last `created_at` and `id`). The price: you cannot jump to \"page 347\" directly, and you must sort by a unique, indexed key. Most infinite-scroll feeds and APIs want exactly this ([[api-design-best-practices]]). When a user really needs random page access over a big result, cap the depth, cache counts, or move the query to a search engine." }
      ]
    },
    {
      id: "tradeoffs",
      title: "Trade-offs and anti-patterns",
      blocks: [
        { t: "table", head: ["Anti-pattern", "Why it hurts", "Fix"], rows: [
          ["WHERE DATE(created_at) = '2025-03-02'", "Function on the column defeats the index", "Range: created_at >= '2025-03-02' AND created_at < '2025-03-03', or an expression index"],
          ["WHERE phone = 12345 when phone is TEXT", "In MySQL, every row is cast and the index is unusable (PostgreSQL rejects the comparison with an error)", "Compare with the same type"],
          ["LIKE '%smith'", "No sorted prefix to seek", "Trigram (pg_trgm) or full-text index, or a search engine"],
          ["Index on every column", "Slow writes, huge storage, planner confusion", "Index for observed queries only"],
          ["SELECT * on a covered query", "Pulls columns not in the index, forcing heap fetches", "Select only needed columns"],
          ["OR across different columns", "May prevent a single index from serving the query", "UNION of two indexed queries, or a bitmap-OR plan"],
          ["Low-cardinality leading column in a composite", "Little narrowing from the first level", "Lead with the equality columns that filter most, or use a partial index"]
        ], caption: "Most index bugs come from the predicate, not the index." },
        { t: "compare", title: "Add an index or not?", items: [
          { name: "Add it", pros: ["Query goes from scan to seek, often 100x to 10,000x fewer pages", "Can also provide ordering and uniqueness", "Cheap to try on a replica"], cons: ["Each write touches one more tree", "More disk and cache pressure", "Longer migrations and backups"], useWhen: "Read-heavy, selective predicates on a large table, run often enough to matter." },
          { name: "Do not add it", pros: ["Faster writes, smaller footprint", "Simpler planner decisions"], cons: ["Scans grow with table size, so the problem returns as data grows"], useWhen: "Small tables (a few thousand rows fit in one or two pages), write-dominated tables, or queries that match large fractions." }
        ] },
        { t: "p", text: "Indexes also have a distributed angle. Once a table is sharded ([[sharding-partitioning]]), a query that does not include the shard key must scatter to every shard unless you maintain a **global secondary index**, which is itself a sharded structure with its own consistency problems. Local per-shard indexes are cheap to maintain but cannot answer \"find user by email\" without asking every shard." }
      ]
    },
    {
      id: "real-world",
      title: "Real systems",
      blocks: [
        { t: "list", items: [
          "**PostgreSQL:** B-tree default, plus GIN, GiST, BRIN, hash and SP-GiST; partial and expression indexes; `INCLUDE` columns; `CREATE INDEX CONCURRENTLY`; `EXPLAIN (ANALYZE, BUFFERS)`.",
          "**MySQL / InnoDB:** clustered primary key, secondary indexes carrying the PK, invisible indexes (hide an index from the optimizer to test dropping it safely), `EXPLAIN ANALYZE` in 8.0.",
          "**MongoDB:** B-tree indexes with compound, multikey (array), text, geospatial and TTL indexes; `explain('executionStats')` shows `IXSCAN` vs `COLLSCAN`.",
          "**DynamoDB:** the table's primary key is the main index (partition key hashed, sort key ordered); local and global secondary indexes add alternate access paths, with global indexes updated asynchronously ([[nosql-types]]).",
          "**Cassandra:** the partition key determines placement and the clustering columns determine on-disk sort order within a partition; secondary indexes exist but are used sparingly, with query-specific tables preferred.",
          "**Elasticsearch:** indexes every field by default, with inverted indexes for text and BKD trees for numbers ([[search-engines]])."
        ] }
      ]
    },
    {
      id: "in-interviews",
      title: "In the interview room",
      blocks: [
        { t: "callout", kind: "interview", title: "The 30-second answer", text: "\"An index is a separate sorted structure, usually a B+tree, that maps column values to rows so the database can seek instead of scan. With a fan-out in the hundreds, a hundred million rows is three or four page reads. I index columns used in selective WHERE, JOIN and ORDER BY clauses, order composite columns with equality first and range or sort last, and use covering or partial indexes when it saves heap fetches or space. The cost is that every write updates every index, plus storage, so I index for observed queries and verify with EXPLAIN. For deep pagination I use keyset instead of OFFSET.\"" },
        { t: "h", text: "How it shows up in system design rounds" },
        { t: "list", items: [
          "In the data model step, say which indexes you need, tied to the API: \"GET /users/{id}/orders sorted by time needs (user_id, created_at DESC).\"",
          "For feeds and messaging: composite index with a time component plus keyset pagination.",
          "For key-value stores: explain that the primary key is the only fast path, and secondary access requires an index you pay for (GSI, inverted index) ([[nosql-types]]).",
          "For sharded designs: the shard key is your coarsest index; every other lookup needs a global index, a lookup table, or a scatter-gather ([[sharding-partitioning]])."
        ] },
        { t: "h", text: "Follow-ups" },
        { t: "list", items: [
          "**\"Why B+tree rather than binary tree or hash table?\"** Wide nodes match disk page size, so depth is 3-4; sorted leaves give ranges and ordering; a hash gives only equality.",
          "**\"Why B+tree rather than B-tree?\"** Internal nodes hold only keys, giving higher fan-out, and linked leaves make range scans sequential.",
          "**\"What is the downside of too many indexes?\"** Slower writes, more storage, more memory pressure, longer vacuum and backup, more planner choices.",
          "**\"The query is slow even with an index. Why?\"** Function on column, type mismatch, low selectivity, stale statistics, wrong column order, or OFFSET.",
          "**\"What is the difference between clustered and non-clustered?\"** Where the row lives; see the table above."
        ] }
      ]
    },
    {
      id: "pitfalls",
      title: "Pitfalls",
      blocks: [
        { t: "list", items: [
          "**Indexing before measuring.** Always capture the slow query and its EXPLAIN first.",
          "**Testing on tiny data.** On a thousand rows every plan is a seq scan and every query is fast. Test with production-like volume and statistics.",
          "**Forgetting the effect on writes** in write-heavy tables such as event logs, where each extra index may cut insert throughput noticeably.",
          "**Assuming column order does not matter.** (a, b) and (b, a) serve different queries.",
          "**Random UUID primary keys on InnoDB** causing page splits and fat secondary indexes.",
          "**Long-running index builds that lock the table.** Use concurrent or online builds, and watch replication lag on replicas ([[replication]]).",
          "**Relying on an index for uniqueness without a constraint.** Use `UNIQUE` so the database enforces it, including under concurrent inserts.",
          "**Believing NULL behaves like a value.** In most databases `col = NULL` is never true, and handling of NULLs in indexes differs per engine."
        ] }
      ]
    }
  ],
  takeaways: [
    "An index is a separate sorted structure, almost always a B+tree, trading write cost and space for fast reads.",
    "With fan-out in the hundreds, a B+tree over 100 million rows has 3 to 4 levels, so a point lookup costs a handful of page reads and the top levels live in cache.",
    "InnoDB clusters rows in the primary key tree and secondary indexes carry the PK; PostgreSQL uses a heap with all indexes pointing at tuple locations.",
    "Composite indexes obey the leftmost-prefix rule: equality columns first, range or sort column last.",
    "A covering index (INCLUDE, or all needed columns) avoids visiting the table; partial and expression indexes shrink the index to what queries use.",
    "Read EXPLAIN (ANALYZE, BUFFERS): look at node type, estimated vs actual rows, rows removed by filter and buffers touched.",
    "Every index slows INSERT, UPDATE and DELETE; index for observed queries and drop unused ones.",
    "OFFSET pagination costs linear in the offset; keyset pagination seeks by an indexed cursor and stays fast."
  ],
  interviewQuestions: [
    { q: "Explain how a B+tree index finds one row among 100 million, and why it is fast.", level: "SDE-2", hint: "Talk about page size, fan-out and depth.", answer: ["Pages of 8-16 KB hold hundreds of keys, so fan-out is a few hundred.", "Depth is log base fan-out of N: about 4 levels for 100M rows, and top levels stay in cache.", "Binary search inside each page, follow child pointer, reach leaf, get row pointer, fetch row.", "Leaves are sorted and linked, so ranges and ORDER BY are sequential reads.", "Splits keep the tree balanced so every lookup costs the same."] },
    { q: "A query WHERE country = 'IN' AND created_at > X ORDER BY created_at DESC LIMIT 50 is slow on a 500M-row table. How do you fix it?", level: "SDE-2", hint: "Design an index that gives filtering and ordering together.", answer: ["Check EXPLAIN: likely a seq scan or an explicit sort of many rows.", "Create a composite index (country, created_at DESC): equality column first, range and sort column last.", "The planner seeks to the country, then walks backward in time and stops after 50 rows, no sort node.", "Add INCLUDE columns if the selected columns are few, to get an index-only scan.", "Mention write cost and building the index concurrently."] },
    { q: "Why can adding an index make a system slower?", level: "SDE-2", hint: "Think about every write path, not the query you are fixing.", answer: ["Each insert, delete and indexed-column update modifies every index and writes WAL for each.", "Indexes consume buffer cache and disk, evicting useful table pages.", "More indexes give the planner more options and sometimes a worse plan.", "Mitigate: index for observed queries, partial indexes, drop unused ones, and monitor idx_scan."] },
    { q: "Design pagination for an infinite-scroll feed with 10 million items per user.", level: "SDE-2", hint: "OFFSET versus a cursor.", answer: ["OFFSET costs linear in depth and shifts under concurrent inserts.", "Use keyset pagination on (created_at, id) with an index in the same order and an opaque cursor token.", "Return a next_cursor; the client sends it back.", "Trade-off: no random jump to page N; use caps or search for that.", "Link to API design: cursors are stable under inserts ([[api-design-best-practices]])."] }
  ],
  quiz: [
    { q: "A table has an index on (country, city, created_at). Which query can use it most effectively?", options: ["WHERE city = 'Pune'", "WHERE created_at > '2025-01-01'", "WHERE country = 'IN' AND city = 'Pune'", "WHERE city = 'Pune' AND created_at > '2025-01-01'"], answer: 2, explain: "The leftmost-prefix rule: a query must constrain a leading run of the index columns. country plus city is a length-2 prefix. The others skip country, so entries matching them are scattered through the tree." },
    { q: "A query returns 40 percent of a 50M-row table and has an index on the filtered column. EXPLAIN shows a sequential scan. What is the best interpretation?", options: ["The index is corrupt; rebuild it", "The planner is correct: reading 40 percent of rows through random index-then-heap jumps costs more than one sequential pass", "Statistics are always wrong in this case", "The database does not support indexes on that type"], answer: 1, explain: "Selectivity is too low. Index lookups cause random I/O per row; when a large fraction is needed, a sequential scan is cheaper. Only if estimates were off would you suspect statistics, which ANALYZE fixes." },
    { q: "In MySQL InnoDB you choose a random UUIDv4 as the primary key of a 2-billion-row table with five secondary indexes. What happens?", options: ["Inserts land at random positions causing page splits, and each secondary index entry carries the 16-byte PK, inflating all indexes", "Nothing notable; UUIDs and bigints behave identically", "InnoDB refuses UUID primary keys", "Reads get faster because rows spread evenly"], answer: 0, explain: "InnoDB clusters rows by PK and copies the PK into every secondary index. A large random key fragments the clustered tree and bloats every index. Sequential or time-ordered ids avoid both." },
    { q: "An API paginates with OFFSET. Page 1 takes 5 ms but page 8,000 (OFFSET 160000) takes 900 ms. Why, and what is the fix?", options: ["The cache is cold; add more RAM", "The index has too many levels; rebuild it", "LIMIT is slow on large values; remove it", "The database must read and discard 160,000 rows before returning 20; switch to keyset pagination on an indexed unique sort key"], answer: 3, explain: "OFFSET is not a seek: skipped rows are still traversed. Keyset pagination uses WHERE (sort_key, id) < cursor ORDER BY ... LIMIT 20 so the index positions directly at the cursor." },
    { q: "Which query cannot use a plain B-tree index on users(email)?", options: ["WHERE email = 'a@x.com'", "WHERE lower(email) = 'a@x.com'", "WHERE email LIKE 'asha%'", "WHERE email > 'm' ORDER BY email LIMIT 10"], answer: 1, explain: "Applying lower() to the column hides it from the index, which is sorted by the raw value. Fix with an expression index on lower(email) or store a normalised column. Equality, prefix LIKE (with a suitable collation) and range/order queries all follow the sorted order." },
    { q: "An events table receives 50k inserts/s and has 9 secondary indexes, most unused. Insert latency is rising. Best first step?", options: ["Add more indexes to speed up reads", "Convert all indexes to hash indexes", "Identify unused and redundant indexes from usage statistics and drop them", "Increase page size to 64 KB immediately"], answer: 2, explain: "Each insert updates all ten trees, so unused indexes are pure write overhead. Usage stats such as idx_scan reveal which ones are never read. Hash indexes would not remove maintenance cost, and page-size changes are heavy and not the first lever." }
  ],
  flashcards: [
    { front: "B+tree", back: "A balanced, wide tree of pages where internal pages hold separator keys and sorted, linked leaf pages hold entries. Depth is about 3-4 for hundreds of millions of rows." },
    { front: "Clustered index", back: "An index whose leaf level contains the full rows (InnoDB's primary key). The table is physically ordered by it." },
    { front: "Leftmost-prefix rule", back: "A composite index on (a, b, c) serves predicates on a, on a+b, or on a+b+c, but not on b or c alone." },
    { front: "Covering index", back: "An index that contains all columns a query needs, allowing an index-only scan with no table access." },
    { front: "Partial index", back: "An index built only on rows satisfying a predicate (WHERE status = 'open'): smaller and cheaper to maintain." },
    { front: "Selectivity", back: "The fraction of rows a predicate matches. Low fraction (high selectivity) makes an index worthwhile; matching more than roughly 5-10 percent often makes a scan cheaper." },
    { front: "Why is OFFSET slow?", back: "The database walks and discards all skipped rows, so cost grows linearly with the offset. Keyset pagination seeks directly to the cursor via the index." },
    { front: "Write cost of indexes", back: "Every INSERT, DELETE and indexed-column UPDATE modifies each index, so write cost and storage grow roughly with the number of indexes." },
    { front: "Sargable predicate", back: "A predicate the optimizer can answer with an index seek: the indexed column appears bare, with no function or cast applied to it." },
    { front: "Index-only scan caveat in PostgreSQL", back: "It requires the visibility map to mark pages all-visible; heavily updated tables fall back to heap fetches until VACUUM." }
  ],
  resources: [
    { title: "Use The Index, Luke", url: "https://use-the-index-luke.com/", type: "article", author: "Markus Winand", why: "The best free, vendor-spanning guide to SQL indexing; start with the anatomy of an index and the WHERE clause chapters.", free: true },
    { title: "We need tool support for keyset pagination", url: "https://use-the-index-luke.com/no-offset", type: "article", author: "Markus Winand", why: "Short, clear case for seek-method pagination over OFFSET.", free: true },
    { title: "PostgreSQL: Using EXPLAIN", url: "https://www.postgresql.org/docs/current/using-explain.html", type: "docs", author: "PostgreSQL Global Development Group", why: "How to read cost, rows and node types; the reference for the examples in this topic.", free: true },
    { title: "PostgreSQL: Multicolumn indexes", url: "https://www.postgresql.org/docs/current/indexes-multicolumn.html", type: "docs", author: "PostgreSQL Global Development Group", why: "Authoritative statement of how column order and leading columns affect index use.", free: true },
    { title: "Designing Data-Intensive Applications, chapter 3: Storage and Retrieval", url: "https://dataintensive.net", type: "book", author: "Martin Kleppmann", why: "Puts B-trees next to LSM-trees and explains why indexes exist at all.", free: false }
  ],
  viz: ["index-scan-cost"]
});
