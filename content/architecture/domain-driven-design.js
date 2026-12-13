SDH.addTopic({
  id: 'domain-driven-design',
  track: 'architecture',
  kind: 'concept',
  title: 'Domain-Driven Design Essentials',
  subtitle: 'Model the business in its own language, draw boundaries where the language changes, and let those boundaries become your service boundaries.',
  level: 2,
  minutes: 35,
  importance: 2,
  tags: ['ddd', 'bounded-context', 'aggregate', 'ubiquitous-language', 'domain-events', 'context-map', 'event-storming'],
  prereqs: ['monolith-vs-microservices'],
  related: ['microservice-patterns', 'data-management-microservices', 'event-driven-architecture', 'cqrs', 'event-sourcing', 'saga-pattern', 'relational-modeling', 'outbox-pattern', 'uml-and-modeling'],
  summary: 'Domain-driven design is a way of building software around a deep model of the business. Its strategic half (ubiquitous language, bounded contexts, context maps) tells you where to draw boundaries; its tactical half (entities, value objects, aggregates, domain events, repositories) tells you how to model inside one. For architects, the payoff is concrete: bounded contexts and aggregates are the best-known guide to service boundaries and transaction boundaries.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the same word means different things',
      blocks: [
        { t: 'p', text: "In an online shop, five teams use the word **product**. To the catalog team a product is a title, photos, a description and categories. To the pricing team it is a price list entry with currency, tax class and discount rules. To the warehouse it is a SKU with a bin location, a weight and a reorder level. To shipping it is a parcel with dimensions and a hazardous-goods flag. To finance it is a revenue line with a cost of goods sold. A single `Product` class that tries to serve all five grows 80 fields, every team edits it, every change risks everyone, and nobody can say what a valid `Product` is." },
        { t: 'p', text: "This is not a coding problem. It is a **modelling** problem: one model cannot serve every purpose, and pretending otherwise creates the 'big ball of mud'. **Domain-driven design (DDD)**, introduced by Eric Evans in his 2003 book *Domain-Driven Design* (the 'blue book'), says: sit with the domain experts, build a model of the business that is **good for one purpose**, speak the same language in the conversation and the code, and draw an explicit boundary around each model so that each can be clean." },
        { t: 'h', text: 'Why architects care' },
        { t: 'p', text: "Splitting a system into services ([[monolith-vs-microservices]]) is easy to do badly: cut by database table or by technical layer and you get chatty services and a distributed monolith. DDD gives you a principled alternative. **A bounded context is the best first guess at a service boundary**, and an **aggregate is the unit of transactional consistency** inside it. If you remember two sentences from this topic, remember those." },
        { t: 'callout', kind: 'note', title: 'Strategic vs tactical DDD', text: "DDD has two halves. **Strategic** design (ubiquitous language, bounded contexts, context maps, subdomains) is about the big picture and is what system-design interviews care about. **Tactical** design (entities, value objects, aggregates, repositories, domain services, domain events) is about the code inside a context. Most people over-invest in the tactical patterns and neglect the strategic ones, which is backwards: the strategic half is where the leverage is." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Strategic design: language, subdomains, bounded contexts',
      blocks: [
        { t: 'h', text: 'Ubiquitous language' },
        { t: 'p', text: "The **ubiquitous language** is a shared vocabulary used by developers and domain experts, in meetings, tickets, tests and code. If the warehouse staff say 'allocate stock to a pick wave' then the code has `Allocation` and `PickWave`, not `ReservationManager` and `BatchProcessor`. When developer and expert disagree on a term, that disagreement is a **discovery**: it usually means two concepts are hiding in one word, and often that you have found a context boundary." },
        { t: 'p', text: "The language is only ubiquitous **within a context**. 'Customer' in Sales (a lead with a pipeline stage) is not 'Customer' in Billing (a legal entity with a tax id and a payment method), and that is fine." },
        { t: 'h', text: 'Subdomains: where to spend your effort' },
        { t: 'p', text: "Look at the **problem space** (the business) before the solution space (the code). Evans and later authors divide a business into subdomains:" },
        { t: 'table', head: ['Type', 'Meaning', 'Shop example', 'Strategy'], rows: [
          ['Core domain', 'What makes the business win; unique, complex, changes often', 'Pricing and recommendations, if that is the shop\'s edge', 'Build in-house with your best people; invest in a rich model'],
          ['Supporting subdomain', 'Necessary and specific to the business, but not a differentiator', 'Order management, inventory', 'Build simply, or customise a package'],
          ['Generic subdomain', 'Solved problem, same everywhere', 'Authentication, payments processing, email, tax', 'Buy or adopt (a vendor or open-source product)']
        ], caption: 'Do not gold-plate generic subdomains. Spend modelling effort where it differentiates.' },
        { t: 'h', text: 'Bounded contexts: the boundary around a model' },
        { t: 'p', text: "A **bounded context** is an explicit boundary within which one model and one ubiquitous language apply consistently. Inside it a term has one meaning. Between contexts, terms are translated. Think of it as the *solution-space* counterpart of a subdomain: subdomains describe the business, bounded contexts describe how you chose to carve up the software. They often line up 1:1, but not always; a legacy system may span several subdomains in one muddy context." },
        { t: 'diagram', dir: 'LR', caption: 'The shop split into bounded contexts. Each has its own model of Product and Customer, and they exchange only the data each needs, usually as events and ids.', nodes: [
          { id: 'cat', label: 'Catalog', kind: 'service', sub: 'Product: title, media, category' },
          { id: 'prc', label: 'Pricing', kind: 'service', sub: 'Product: price rule, currency' },
          { id: 'inv', label: 'Inventory', kind: 'service', sub: 'Product: SKU, bin, stock level' },
          { id: 'ord', label: 'Ordering', kind: 'service', sub: 'Order, OrderLine, snapshot of price' },
          { id: 'pay', label: 'Payments', kind: 'service', sub: 'Payment, Refund' },
          { id: 'shp', label: 'Shipping', kind: 'service', sub: 'Shipment, Parcel' },
          { id: 'bus', label: 'Event bus', kind: 'stream' }
        ], edges: [
          { from: 'cat', to: 'bus', label: 'ProductPublished' },
          { from: 'bus', to: 'prc' },
          { from: 'bus', to: 'inv' },
          { from: 'ord', to: 'bus', label: 'OrderPlaced' },
          { from: 'bus', to: 'pay' },
          { from: 'bus', to: 'shp' },
          { from: 'prc', to: 'ord', label: 'price quote (API)' }
        ] },
        { t: 'p', text: "Note what travels between contexts: **identifiers and facts**, not shared objects. The Ordering context stores `productId`, a `unitPrice` and a `titleAtPurchase` as a snapshot, because an order should keep showing what the customer bought even if the catalog later renames or reprices the product. That is not duplication to be fixed; it is the model of Ordering." },
        { t: 'h', text: 'Context maps: how contexts relate' },
        { t: 'p', text: "A **context map** documents the relationships between bounded contexts, both technical (APIs, events) and organisational (who owns what, who has power over whom). Evans names the patterns:" },
        { t: 'table', head: ['Relationship', 'What it means', 'Typical use'], rows: [
          ['Partnership', 'Two teams succeed or fail together and coordinate changes and releases', 'Two closely linked contexts built at the same time'],
          ['Shared kernel', 'Two contexts share a small piece of model and code, changed only by agreement', 'Use sparingly: it is a coupling that behaves like a shared library'],
          ['Customer-supplier', 'Upstream supplies, downstream is the customer; downstream needs influence the upstream plan', 'Pricing (upstream) to Ordering (downstream) with agreed contract'],
          ['Conformist', 'Downstream accepts the upstream model as is, because it has no leverage', 'Integrating with a dominant external system or a large vendor API'],
          ['Anti-corruption layer', 'Downstream translates the upstream model into its own to protect it ([[microservice-patterns]])', 'Integrating with legacy or a messy vendor model'],
          ['Open host service', 'Upstream publishes a clean, versioned protocol for many consumers', 'A public API or platform capability'],
          ['Published language', 'A well-documented shared exchange format (events, schemas)', 'Domain events with an Avro or Protobuf schema, JSON Schema'],
          ['Separate ways', 'No integration; the contexts solve their own problems independently', 'When the cost of integration exceeds its value']
        ] },
        { t: 'diagram', dir: 'LR', caption: 'A context map with relationship labels. U = upstream, D = downstream. The arrow direction shows who depends on whom.', nodes: [
          { id: 'cat', label: 'Catalog', kind: 'service' },
          { id: 'prc', label: 'Pricing', kind: 'service' },
          { id: 'ord', label: 'Ordering', kind: 'service' },
          { id: 'pay', label: 'Payments', kind: 'service' },
          { id: 'psp', label: 'Payment vendor', kind: 'external' },
          { id: 'leg', label: 'Legacy ERP', kind: 'external' }
        ], edges: [
          { from: 'cat', to: 'prc', label: 'published language (U to D)' },
          { from: 'prc', to: 'ord', label: 'customer-supplier' },
          { from: 'ord', to: 'pay', label: 'partnership' },
          { from: 'pay', to: 'psp', label: 'anti-corruption layer' },
          { from: 'leg', to: 'ord', label: 'ACL (strangler)' }
        ] },
        { t: 'h', text: 'Finding boundaries: event storming' },
        { t: 'p', text: "How do you actually find the contexts? A popular workshop technique is **event storming** (Alberto Brandolini). Bring developers and domain experts into a room with a long wall and orange sticky notes. Step 1: write every **domain event** you can think of in past tense (`OrderPlaced`, `PaymentCaptured`, `StockReserved`, `ParcelShipped`) and order them on a timeline. Step 2: add the **commands** that cause them and the **actors**. Step 3: cluster events around the **aggregates** that own them (`Order`, `Payment`, `Shipment`). Step 4: look for **seams**: places where the language changes, where different experts are needed, where a different team is responsible, where consistency is not needed. Those seams are your candidate bounded contexts." },
        { t: 'callout', kind: 'tip', title: 'Heuristics for a good boundary', text: "A good boundary has (a) one coherent language, (b) high cohesion inside and few, narrow interactions outside, (c) one team that can own it, (d) its own data that no other context reads directly, and (e) a consistency requirement that stops at the boundary. If two candidate contexts must always change together and need strong consistency between them, they are probably one context." }
      ]
    },
    {
      id: 'tactical',
      title: 'Tactical design: entities, value objects, aggregates, events',
      blocks: [
        { t: 'h', text: 'Entities versus value objects' },
        { t: 'p', text: "An **entity** has an **identity** that persists through change. Order 881 is the same order whether its status is PENDING or SHIPPED, and two orders with identical contents are still different orders. Entities are compared by id and have a lifecycle." },
        { t: 'p', text: "A **value object** has **no identity**; it is defined entirely by its attributes, is **immutable**, and two with the same attributes are interchangeable. `Money(1999, 'INR')`, `Address`, `DateRange`, `Quantity`, `Email` are value objects. If you change a value object you replace it. They carry rules (`Money` refuses to add INR to USD) and make code safer than raw primitives. A common mistake is the opposite: modelling everything as an entity with an id and a table, producing joins where an embedded value would do." },
        { t: 'table', head: ['', 'Entity', 'Value object'], rows: [
          ['Identity', 'Yes (an id that outlives attribute changes)', 'No; equal if all attributes are equal'],
          ['Mutability', 'Changes over time', 'Immutable; replace instead of mutate'],
          ['Equality', 'By id', 'By value'],
          ['Example in the shop', 'Order, Customer, Shipment', 'Money, Address, Sku, DateRange'],
          ['Persistence', 'Own row or document, keyed by id', 'Usually embedded in its owner (columns or a nested document)']
        ] },
        { t: 'h', text: 'Aggregates: the consistency boundary' },
        { t: 'p', text: "An **aggregate** is a cluster of entities and value objects that must be consistent **together**, with one entity as its **root**. All outside access goes through the root, and the root enforces the **invariants** (rules that must always hold). Take the Order aggregate: root `Order`, containing `OrderLine` entities and a `Money` total. An invariant: 'the total equals the sum of its lines, and a SHIPPED order cannot be edited'. You cannot add a line by writing to the `order_lines` table directly; you call `order.addLine(...)`, and the root checks the rule." },
        { t: 'diagram', dir: 'TB', caption: 'The Order aggregate. The root guards the invariants; outside code never touches OrderLine directly, and other aggregates are referenced by id only.', nodes: [
          { id: 'root', label: 'Order (aggregate root)', kind: 'service', sub: 'id, status, total' },
          { id: 'l1', label: 'OrderLine', kind: 'service', sub: 'productId, qty, unitPrice' },
          { id: 'l2', label: 'OrderLine', kind: 'service', sub: 'productId, qty, unitPrice' },
          { id: 'addr', label: 'Address (value object)', kind: 'storage' },
          { id: 'cust', label: 'Customer aggregate', kind: 'external', sub: 'referenced by customerId' }
        ], groups: [{ label: 'One transaction, one aggregate', nodes: ['root', 'l1', 'l2', 'addr'] }], edges: [
          { from: 'root', to: 'l1' },
          { from: 'root', to: 'l2' },
          { from: 'root', to: 'addr' },
          { from: 'root', to: 'cust', label: 'id only', dashed: true }
        ] },
        { t: 'p', text: "The rules of thumb, usually credited to Evans and refined by Vaughn Vernon, are what make aggregates relevant to system design:" },
        { t: 'list', ordered: false, items: [
          "**Transaction boundary = aggregate boundary.** One aggregate is changed per transaction. Changes that span aggregates are handled by **eventual consistency** (events, sagas), not by one big transaction.",
          "**Keep aggregates small.** A large aggregate means large locks, contention and slow loads. Include only what must be consistent at the same instant.",
          "**Reference other aggregates by identity**, not by object pointer. `Order` holds a `customerId`, not a `Customer`.",
          "**Load and save whole aggregates** through a **repository** (an interface that looks like an in-memory collection: `orders.findById`, `orders.save`). The repository hides the database.",
          "**Version for concurrency.** Aggregates map naturally to optimistic locking: a version number on the root detects concurrent changes.",
          "**Aggregate boundary is also a good shard key.** All data for one aggregate lives together, so partitioning by aggregate id keeps transactions local ([[sharding-partitioning]])."
        ] },
        { t: 'code', lang: 'java', caption: 'A small aggregate: the root enforces invariants, Money is an immutable value object, and a domain event is recorded rather than published directly.', code: "public record Money(long minor, String currency) {\n    public Money {\n        if (minor < 0) throw new IllegalArgumentException(\"negative\");\n    }\n    public Money plus(Money o) {\n        if (!currency.equals(o.currency)) throw new IllegalArgumentException(\"currency mismatch\");\n        return new Money(minor + o.minor, currency);\n    }\n}\n\npublic class Order {                       // aggregate root (entity)\n    private final String id;\n    private final String customerId;       // other aggregate: by id only\n    private final List<OrderLine> lines = new ArrayList<>();\n    private Status status = Status.PENDING;\n    private long version;                  // optimistic locking\n    private final List<Object> events = new ArrayList<>();\n\n    public Order(String id, String customerId) { this.id = id; this.customerId = customerId; }\n\n    public void addLine(String productId, int qty, Money unitPrice) {\n        if (status != Status.PENDING) throw new IllegalStateException(\"order is \" + status);\n        if (qty <= 0) throw new IllegalArgumentException(\"qty\");\n        lines.add(new OrderLine(productId, qty, unitPrice));\n    }\n\n    public Money total() {\n        return lines.stream().map(OrderLine::subtotal).reduce(new Money(0, \"INR\"), Money::plus);\n    }\n\n    public void place() {\n        if (lines.isEmpty()) throw new IllegalStateException(\"empty order\");\n        status = Status.PLACED;\n        events.add(new OrderPlaced(id, customerId, total())); // saved with the aggregate (outbox)\n    }\n\n    public List<Object> pullEvents() { var e = List.copyOf(events); events.clear(); return e; }\n    enum Status { PENDING, PLACED, SHIPPED, CANCELLED }\n}" },
        { t: 'h', text: 'Domain events: facts that connect aggregates and contexts' },
        { t: 'p', text: "A **domain event** records something meaningful that **has happened** in the business, named in the past tense in the ubiquitous language: `OrderPlaced`, `PaymentCaptured`, `StockDepleted`. Events are immutable facts. They are the preferred way for one aggregate to cause something in another, and for one bounded context to tell another what happened, because they decouple the producer from consumers: Ordering does not know Shipping exists, it just announces `OrderPlaced`." },
        { t: 'list', ordered: false, items: [
          "**Inside a context** events can be handled synchronously in the same transaction (to update other parts of the same aggregate) or after commit.",
          "**Between contexts** events travel through a broker ([[event-driven-architecture]], [[pub-sub]]). To publish reliably with the database change, use the transactional outbox ([[outbox-pattern]]).",
          "**Domain events versus integration events:** a domain event is part of the model; an **integration event** is the published, versioned contract for other contexts. Do not leak internal event structure; publish a deliberately designed message (the 'published language').",
          "**Event naming test:** if you cannot say it in the past tense as a business fact, it is probably a command (`PlaceOrder`) or a technical notification (`RowUpdated`)."
        ] },
        { t: 'h', text: 'Other building blocks in one line each' },
        { t: 'list', ordered: false, items: [
          "**Repository:** collection-like interface for loading and saving aggregates.",
          "**Domain service:** a stateless operation that does not belong to one entity (`TransferFunds` involving two accounts, `PricingPolicy`).",
          "**Application service:** orchestrates a use case (load aggregate, call method, save, publish) without containing domain rules.",
          "**Factory:** encapsulates complex creation of an aggregate with its invariants.",
          "**Anti-corruption layer:** translation at a boundary with a foreign model ([[microservice-patterns]])."
        ] }
      ]
    },
    {
      id: 'service-boundaries',
      title: 'From DDD to service boundaries',
      blocks: [
        { t: 'p', text: "Here is the practical recipe, using the shop. The aim is not to produce twenty services but to decide where boundaries belong and where you can afford to leave them inside a modular monolith ([[monolith-vs-microservices]])." },
        { t: 'steps', title: 'From domain to services', items: [
          { title: 'Run event storming and list the events', text: 'Output: a timeline from BrowseCatalog through OrderPlaced, PaymentCaptured, StockReserved, ParcelShipped, OrderDelivered, RefundIssued, with commands and actors.' },
          { title: 'Find the aggregates and their invariants', text: 'Order, Payment, StockItem, Shipment, Cart, Customer. Ask for each: which rules need immediate consistency? An order total and its lines: yes. An order and the stock level: no, the business accepts a reservation step with expiry.' },
          { title: 'Cluster aggregates into bounded contexts', text: 'Group by language and ownership: Catalog, Pricing, Inventory, Ordering, Payments, Shipping, Customer Accounts. Each context owns its aggregates and their data.' },
          { title: 'Classify subdomains and decide the build/buy and packaging', text: 'Payments processing is generic (use a vendor behind an ACL). Pricing is core (own team, rich model). Notifications are generic (a vendor). Packaging: start each context as a module; extract a service for the ones with a clear team, scaling or isolation need.' },
          { title: 'Draw the context map and the flows', text: 'Mark upstream and downstream, the contract style (API or event), and the cross-context workflows. Workflows that span contexts become sagas ([[saga-pattern]]); queries that span contexts become composition or read models ([[cqrs]], [[data-management-microservices]]).' }
        ] },
        { t: 'h', text: 'Tests to validate a boundary' },
        { t: 'list', ordered: false, items: [
          "**The change test:** list the last ten features. If most of them touch two contexts, the boundary is in the wrong place or the contexts should merge.",
          "**The team test:** can one small team own it, understand it fully and be on call for it? (Conway's law: [[monolith-vs-microservices]].)",
          "**The data test:** does it own its data, and does anyone else need to read that data directly? If yes, expose it by API or event, not by table.",
          "**The consistency test:** are there invariants that must hold across the boundary? If so you have split an aggregate; merge them.",
          "**The vocabulary test:** do the two sides use the same words for different things? If so, a boundary is likely right.",
          "**The call-chain test:** does a common request need 6 synchronous hops across contexts? You may have cut too fine."
        ] },
        { t: 'callout', kind: 'sde2', title: 'Aggregates are not services', text: "A common leap is 'one aggregate, one microservice'. Usually a service contains several aggregates of one context. The aggregate is a transaction boundary; the service is a deployment and ownership boundary. Make an aggregate its own service only when it has distinct scaling, ownership or isolation needs." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and when DDD is overkill',
      blocks: [
        { t: 'table', head: ['Benefit', 'Cost'], rows: [
          ['A shared language reduces translation errors between business and engineering', 'Requires sustained access to domain experts and time for modelling; hard in organisations where engineers only receive tickets'],
          ['Bounded contexts give principled service and team boundaries', 'Boundaries found early can be wrong; the model keeps evolving and refactoring a context boundary is expensive once it is a service'],
          ['Aggregates tell you the transaction scope and shard key', 'Cross-aggregate rules need eventual consistency, sagas and compensations, more complex than one SQL transaction'],
          ['Rich domain models keep business rules in one place', 'More code and ceremony than CRUD; a rich model is wasted on a domain that is just forms over a database'],
          ['Events decouple contexts', 'Event design, schema evolution, ordering and idempotency become your problems ([[idempotency-exactly-once]])']
        ] },
        { t: 'h', text: 'When it is overkill' },
        { t: 'list', ordered: false, items: [
          "**CRUD-shaped domains:** an admin back office, a content form or a simple lookup service has little behaviour to model. Use a simple layered design.",
          "**Generic subdomains:** do not build a rich domain model of payments processing or email delivery; buy it.",
          "**Tiny teams and throwaway prototypes:** a handful of people who all share the context do not need formal context maps. Use the vocabulary habit and move on.",
          "**Data-science and analytics pipelines:** the model is data transformations, not business rules; DDD adds little."
        ] },
        { t: 'h', text: 'Common ways DDD goes wrong' },
        { t: 'list', ordered: false, items: [
          "**Tactical patterns without strategy:** teams adopt repositories and aggregates everywhere and never talk to domain experts or draw contexts. They get ceremony without insight.",
          "**One enterprise-wide canonical model:** the opposite of bounded contexts. A single 'Customer' that every system must conform to becomes a lowest-common-denominator bottleneck.",
          "**Anemic domain model:** entities that are bags of getters and setters, with all the logic in 'service' classes, which loses the point (rules guarded by the root).",
          "**Giant aggregates:** modelling an entire customer with all orders, addresses and payments as one aggregate, causing contention and slow loads.",
          "**Shared kernel creep:** a 'common' module of domain types that every context imports, silently coupling them."
        ] }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world use',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Origin:** Eric Evans's 2003 book codified practices that experienced object modelers were already using. Vaughn Vernon's *Implementing Domain-Driven Design* (2013) and *Domain-Driven Design Distilled* (2016) made them more practical and introduced the small-aggregate rules.",
          "**Microservices and DDD:** the microservices literature (Sam Newman, Chris Richardson, Martin Fowler) consistently points to bounded contexts as the way to find service boundaries. Fowler's write-up of bounded contexts is explicit that each context may be implemented as a service or a module.",
          "**Uber** has publicly described grouping its very large service estate into domains with gateways in a 'domain-oriented microservice architecture' (DOMA), which is DDD thinking applied to taming service sprawl.",
          "**Shopify** has described using domain-oriented components inside its modular monolith, with enforced boundaries between them.",
          "**Event storming** is widely used in industry for discovery workshops before and during migrations; Brandolini's technique is the standard reference.",
          "**Financial and insurance systems** are frequent adopters because their domains are rich in rules (policies, claims, ledgers) and benefit from explicit models and domain events; ledger-style append-only events relate to [[event-sourcing]].",
          "**Frameworks and tools:** Axon (JVM, aggregates plus event sourcing plus sagas), Spring Modulith (module boundaries in a Spring monolith), and architecture-test tools such as ArchUnit to enforce context boundaries in code."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "You will not be asked to define 'aggregate' in a vacuum, but DDD vocabulary is how strong candidates justify decomposition. When you propose services for an e-commerce, ride-hailing or booking system, say 'I would split along bounded contexts: Ordering, Payments, Inventory, Shipping, each owning its data', then show where consistency is needed and where events are enough. Use aggregates to answer 'what is your transaction boundary?' and 'what is your shard key?'." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "DDD models the business with a ubiquitous language shared by engineers and domain experts, and splits the system into bounded contexts, each with its own consistent model; 'product' means different things to catalog, pricing and inventory. Within a context I model entities, which have identity, and value objects, which are immutable and compared by value, grouped into aggregates whose root enforces invariants and defines the transaction boundary. Contexts talk through events and APIs, and a context map says who is upstream. I use bounded contexts as the first guess for service boundaries and aggregates as the unit of consistency and sharding." },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "**'How do you decide service boundaries?'** Event storming, bounded contexts, the change/team/data/consistency tests; data ownership is the hard rule.",
          "**'Where do transactions end?'** At the aggregate. Across aggregates use events and sagas ([[saga-pattern]]).",
          "**'Entity versus value object?'** Identity and mutability; Money and Address are value objects, Order and Customer are entities.",
          "**'How do contexts share data?'** By events and APIs with ids and snapshots; no shared tables. Each context stores what it needs (Ordering keeps a price snapshot).",
          "**'What is an anti-corruption layer?'** Translation at the boundary to protect your model from a legacy or vendor model.",
          "**'Is one aggregate one microservice?'** No; a service usually holds several aggregates of one context."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What distinguishes a strong answer', text: "Using DDD ideas to make a concrete decision (here is the aggregate, so here is the shard key and the transaction scope; here are two contexts, so here is the event between them), not reciting the glossary. Also knowing the downside: boundaries found too early are costly to move." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Boundaries by data tables or technical layer.** Contexts are about language and ownership, not about which tables exist.",
          "**Aggregates that are too big.** Symptoms: lock contention, optimistic-lock retries, slow loads, large payloads. Split by invariants, and use events to coordinate.",
          "**Aggregates that are too small.** If a rule must hold instantly across two objects and they are separate aggregates, you will need distributed coordination for something that should have been one transaction.",
          "**Holding object references across aggregates.** Loads blow up into the whole object graph and transaction scope creeps. Use ids.",
          "**One transaction updating two aggregates in two services.** That is a distributed transaction in disguise; use a saga.",
          "**Leaking internal events as the public contract.** Consumers couple to your internal model. Publish a versioned integration event.",
          "**Ignoring the ubiquitous language in the code.** Class names like `Manager`, `Helper`, `Processor` hide the model; use the experts' words.",
          "**Premature microservices from a first-draft context map.** Start as modules, learn, and then promote contexts to services.",
          "**Skipping domain experts.** A model built by developers alone is a guess, however elegant."
        ] }
      ]
    }
  ],
  takeaways: [
    "DDD models the business with a ubiquitous language shared by experts and engineers; the same word legitimately means different things in different contexts.",
    "A bounded context is an explicit boundary within which one model is consistent; it is the best first guess for a service or module boundary.",
    "A context map records relationships between contexts (partnership, customer-supplier, conformist, anti-corruption layer, open host, published language, separate ways).",
    "Entities have identity and lifecycle; value objects are immutable and compared by value (Money, Address).",
    "An aggregate is a cluster with a root that enforces invariants; one transaction per aggregate, reference others by id, keep aggregates small.",
    "Domain events are past-tense facts used to connect aggregates and contexts, published reliably via the outbox pattern.",
    "Use event storming and the change, team, data and consistency tests to find boundaries; an aggregate is not automatically a service.",
    "Invest DDD effort in the core domain; buy generic subdomains; avoid DDD ceremony for CRUD."
  ],
  interviewQuestions: [
    { q: 'How would you decide the service boundaries for an e-commerce platform?', level: 'SDE-2', hint: 'Bounded contexts, data ownership, consistency.', answer: [
      'Run event storming to find events and aggregates (Order, Payment, StockItem, Shipment), then cluster them by language and ownership into contexts: Catalog, Pricing, Inventory, Ordering, Payments, Shipping.',
      'Validate with the change test, team test, data ownership test and consistency test; merge contexts that always change together or need strong consistency.',
      'Each context owns its data; cross-context flows use events and sagas; queries use composition or read models.',
      'Start as modules in a monolith and extract services where a team, scaling or isolation need exists.'
    ] },
    { q: 'What is an aggregate, and how does it affect transactions and sharding?', level: 'SDE-2', hint: 'Invariants, root, one transaction per aggregate.', answer: [
      'A cluster of entities and value objects treated as a unit for consistency, accessed only through its root, which enforces invariants.',
      'One aggregate is modified per transaction; cross-aggregate consistency is eventual via events or sagas. Use a version on the root for optimistic concurrency.',
      'Because all of an aggregate\'s data is accessed together, the aggregate id is a natural shard key and keeps transactions local to one shard.',
      'Keep aggregates small and reference others by id.'
    ] },
    { q: 'Ordering needs the product name and price, which Catalog and Pricing own. How do you model that without a shared database?', level: 'SDE-2', hint: 'Snapshot at the time of the business fact.', answer: [
      'Ordering stores a snapshot on each order line (productId, name at purchase, unit price at purchase) because an order is a historical fact that must not change when the catalog changes.',
      'At checkout it asks Pricing for a quote through an API (or reads a locally replicated price view fed by events).',
      'Catalog and Pricing publish integration events (ProductPublished, PriceChanged) as a published language; consumers keep whatever read models they need.',
      'No context reads another\'s tables.'
    ] },
    { q: 'What is an anti-corruption layer and when do you need one?', level: 'SDE-2', hint: 'Protect your model from a foreign one.', answer: [
      'A translation boundary (facade, adapter, translator) that converts a legacy or vendor model into your domain model, so foreign concepts never leak.',
      'Needed when integrating with legacy systems being strangled, third-party APIs, or an upstream context you cannot influence and do not want to conform to.',
      'Cost is an extra hop and code to maintain; it is temporary for legacy migrations and permanent for vendors.'
    ] }
  ],
  quiz: [
    { q: 'The Catalog, Pricing and Warehouse teams each need a Product with different fields and rules. What does DDD recommend?', options: ['One shared Product class owned by a central team', 'A Product model per bounded context, linked by product id and events', 'A single shared Product table with nullable columns', 'Move all three into one service and one class'], answer: 1, explain: 'Different purposes need different models. A single enterprise-wide Product becomes a lowest-common-denominator bottleneck. Separate contexts with ids and events let each model stay clean.' },
    { q: 'Which of these is best modelled as a value object?', options: ['Order', 'Customer', 'Money (amount and currency)', 'Shipment'], answer: 2, explain: 'Money has no identity; two Money(100, INR) are interchangeable, and it should be immutable. Order, Customer and Shipment have identities and lifecycles, so they are entities.' },
    { q: 'An Order aggregate and a StockItem aggregate must both change when an order is placed, and they live in different services. What is the right approach?', options: ['Wrap both in one distributed ACID transaction (2PC)', 'Update both with direct SQL against a shared database', 'Merge all aggregates into one giant aggregate', 'Change one aggregate per transaction and coordinate with events or a saga, accepting eventual consistency'], answer: 3, explain: 'The aggregate is the transaction boundary. Spanning aggregates calls for eventual consistency with sagas and events; 2PC is brittle, shared databases couple services, and giant aggregates cause contention.' },
    { q: 'You find that nearly every feature touches both the Orders context and the Payments context, and they need strong consistency between order total and payment authorisation. What does this suggest?', options: ['The boundary may be wrong; consider merging them or revisiting where the invariant lives', 'Add more events between them', 'Add a service mesh', 'Put each in a different time zone'], answer: 0, explain: 'If two contexts always change together and need immediate consistency, they behave like one aggregate or context. Merging them (or moving the invariant) is cheaper than building distributed coordination for something that should be local.' },
    { q: 'In a context map, a downstream team integrates with a legacy system whose model is awkward and cannot be changed. What relationship should they choose to protect their own model?', options: ['Shared kernel', 'Conformist', 'Partnership', 'Anti-corruption layer'], answer: 3, explain: 'An ACL translates the upstream model into the downstream model at the boundary. Conformist means accepting the upstream model, which would let legacy concepts spread; a shared kernel and a partnership require cooperation that a legacy system cannot give.' },
    { q: 'A team models Customer, with all their orders, addresses and payment methods, as one aggregate. What is the most likely problem?', options: ['The aggregate is too small to be useful', 'Contention and slow loads, because unrelated changes to one customer lock and rewrite a huge object graph', 'Value objects cannot live inside aggregates', 'Events cannot be published from large aggregates'], answer: 1, explain: 'Aggregates should be small and contain only what must be consistent together. Orders, addresses and payment methods have separate lifecycles; they should be separate aggregates referenced by customer id.' }
  ],
  flashcards: [
    { front: 'Ubiquitous language', back: 'Shared vocabulary between engineers and domain experts, used in conversation and code, valid within one bounded context.' },
    { front: 'Bounded context', back: 'An explicit boundary within which one domain model and language are consistent. The best first guess at a service or module boundary.' },
    { front: 'Core, supporting, generic subdomain', back: 'Core: competitive edge, invest heavily. Supporting: necessary but not differentiating. Generic: solved problem, buy or adopt.' },
    { front: 'Entity vs value object', back: 'Entity: identity persists through change (Order). Value object: immutable, equal by attributes, no identity (Money, Address).' },
    { front: 'Aggregate', back: 'A cluster of objects with a root that enforces invariants; accessed only through the root; the unit of transactional consistency and loading.' },
    { front: 'Aggregate design rules', back: 'One aggregate per transaction, keep them small, reference other aggregates by id, use eventual consistency across aggregates, version the root.' },
    { front: 'Domain event', back: 'An immutable past-tense business fact (OrderPlaced). Connects aggregates and contexts; publish reliably with the outbox.' },
    { front: 'Context map', back: 'Diagram of relationships between bounded contexts: partnership, shared kernel, customer-supplier, conformist, ACL, open host service, published language, separate ways.' },
    { front: 'Event storming', back: 'Workshop where experts and developers place domain events on a timeline, then find commands, aggregates and context boundaries.' },
    { front: 'Is one aggregate one microservice?', back: 'No. A service usually holds several aggregates of one bounded context; aggregates are transaction boundaries, services are deployment and ownership boundaries.' }
  ],
  resources: [
    { title: 'Bounded Context', url: 'https://martinfowler.com/bliki/BoundedContext.html', type: 'article', author: 'Martin Fowler', why: 'Short and clear explanation of the central strategic pattern, with the multiple-meanings example.', free: true },
    { title: 'DDD Aggregate', url: 'https://martinfowler.com/bliki/DDD_Aggregate.html', type: 'article', author: 'Martin Fowler', why: 'Concise definition of aggregates, roots and consistency boundaries.', free: true },
    { title: 'Ubiquitous Language', url: 'https://martinfowler.com/bliki/UbiquitousLanguage.html', type: 'article', author: 'Martin Fowler', why: 'Why a shared language matters and how it shapes the code.', free: true },
    { title: 'Domain-Driven Design Reference', url: 'https://www.domainlanguage.com/ddd/reference/', type: 'docs', author: 'Eric Evans', why: 'Evans\'s own free summary of the pattern definitions from the blue book.', free: true },
    { title: 'Domain-Driven Design: Tackling Complexity in the Heart of Software', url: 'https://www.dddcommunity.org/book/evans_2003/', type: 'book', author: 'Eric Evans', why: 'The original book; read the strategic design chapters even if you skip the rest.', free: false }
  ]
});
