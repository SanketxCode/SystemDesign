/* Design-round questions reported by candidates for SDE-2 level roles.
   Every entry comes from a page that was opened and is paraphrased from it. Reports are anonymous and unverified.
   R(company, page, level, date posted, [[round, question, follow-ups, matching topic ids]])
   Add only what a real page says. Company tags across the site are derived from this file. */
(function () {
  var reports = [];
  var BASE = 'https://interviewexperiences.in/experience/';
  var SLUG = { Amazon: 'amazon', Microsoft: 'microsoft', Uber: 'uber', Atlassian: 'atlassian', Flipkart: 'flipkart' };
  function R(company, page, level, date, qs) {
    reports.push({ company: company, url: BASE + SLUG[company] + '/' + page, source: 'interviewexperiences.in', level: level, date: date,
      questions: qs.map(function (q) { return { round: q[0], q: q[1], followups: q[2] || '', topics: q[3] || [] }; }) });
  }
  var H = 'HLD', L = 'LLD', M = 'Machine coding', A = 'Amazon', S = 'Microsoft', U = 'Uber', T = 'Atlassian', F = 'Flipkart';

  R(A, 'amazon-sde-2-interview-experience-alexa-devices-28-yoe-mayjune-2026', 'SDE 2, 2.8 years', '2026-10-04', [
    [L, 'Design a delivery estimation service', 'requirements, scale, accuracy, latency, reliability'],
    [H, 'Design a job scheduler that runs a job only after its dependencies finish', 'topological order, queues, partitioning, retries with backoff', ['cs-job-scheduler']],
    [L, 'Design a Netflix-style subscription system', 'users, plans, catalog, streaming, scale'],
    [L, 'Migrate users from an old database to a new one behind the same API, using a saga', 'saga steps, context and orchestrator classes']]);
  R(A, 'my-amazon-sde-2-interview-experience-hyderabad', 'SDE-2', '2026-11-04', [
    [L, 'Design an e-commerce system: entities, classes, interfaces and patterns', ''],
    [H, 'Design event booking with a limited number of seats', 'concurrent bookings, caching, traffic spikes', ['cs-ticket-booking']]]);
  R(A, 'amazon-sde2-interview-experience-1885', 'SDE II, 5 years', '2026-10-24', [
    [L, 'Design an agentic chatbot that answers user queries', ''],
    [H, 'Design smart-meter electricity monitoring with a household usage dashboard', '']]);
  R(A, 'amazon-sde-ii-interview-experience-2', 'SDE II', '2026-10-22', [
    [H, 'Design an examination system: registration, delivery, scoring and results', ''],
    [H, 'Predict a customer\'s issue from past orders and route them to a support agent', 'chat spikes, SQL vs NoSQL, ACID']]);
  R(A, 'amazon-sde-2-india-oct-2026-dsa-lld-rounds-result-awaited', 'SDE 2, 5 years', '2026-10-17', [
    [L, 'Design package delivery: orders, packages, agents and failed deliveries', 'priority for Prime customers']]);
  R(A, 'amazon-sde-2-sept-2026-rejected', 'SDE 2, 8 years', '2026-10-16', [
    [L, 'Design delivery slot booking for a grocery service', ''],
    [H, 'Design a vaccine appointment booking platform like CoWIN', '', ['cs-ticket-booking']]]);
  R(A, 'amazon-sde-2-interview-experience-2560', 'SDE-2', '2026-09-16', [
    [H, 'Design ChatGPT, with no requirements given', ''],
    [L, 'Design a logging framework', '', ['lld-logger']]]);
  R(A, 'amazon-sde-2-interview-experience-selected', 'SDE-2', '2026-09-15', [
    [H, 'Design attendance management for hourly employees', 'data model, event flow, consistency, failures, observability'],
    [L, 'Design a file search utility with AND/OR filters on attributes', 'extensible filter design', ['lld-file-system']]]);
  R(A, 'amazon-sde-2-l5-spain-9-yoe', 'SDE 2 (L5), 9 years', '2026-09-10', [
    [L, 'Design publish-subscribe with subscribe and unsubscribe per event type', '']]);
  R(A, 'amazon-sde2-interview-experience-aug-26-blr-33-yoe', 'SDE2, 3.3 years', '2026-09-09', [
    [H, 'Design inventory management', 'no overselling under concurrent orders, locking'],
    [L, 'Design a rate limiter', 'window vs token bucket, distributed Redis, consistency', ['lld-rate-limiter']]]);
  R(A, 'amazon-sde-2-selected-aug-2026-blr', 'SDE II', '2026-09-03', [
    [L, 'Design booking where customers drop items at a nearby store (reverse Locker)', 'nearest-store lookup'],
    [H, 'Design configuration sync across devices', '']]);

  R(S, 'microsoft-sde-2-interview-experience-3-yoe-offer-received', 'SWE II, 3 years', '2026-10-14', [
    [L, 'Implement a music player like Spotify', 'shuffle, state management, offline support', ['lld-music-player']]]);
  R(S, 'sde-2-microsoft-interview-experience', 'SDE-2', '2026-08-15', [
    [L, 'Design a desktop notification system for apps (AI-assisted round)', 'APIs, priority, persistence', ['lld-notification']],
    [H, 'Find restaurants within 10 km for food delivery', '', ['cs-proximity-service']]]);
  R(S, 'microsoft-sde2-interview-exp-45-yoe-selected', 'SDE II, 4.5 years', '2026-05-19', [
    [L, 'Design a comment service for reviewers on a document', 'API design, trade-offs'],
    [L, 'Find the lines in a document that match a query', 'lines deleted after results are returned'],
    [L, 'Design a key-value store with get, put and delete', 'per-key expiry, expiry races, LRU', ['lld-kv-store', 'lld-lru-cache']]]);
  R(S, 'microsoft-sde2-hyderabadnoida-march-2026-selected', 'SDE2 (L61/62), 3.5 years', '2026-03-28', [
    [M, 'Design a task scheduler like cron or Airflow', 'recurring tasks, dependencies, thread safety', ['cs-job-scheduler']],
    [H, 'Design Microsoft Teams messaging', 'WebSockets vs long polling, very large groups, message ordering', ['cs-chat-system']]]);
  R(S, 'selected-microsoft-sde2-interview-experience', 'SDE II, 4.5 years', '2026-03-09', [
    [L, 'Design a data access layer whose data source can change at runtime', 'dependency injection, factory, strategy'],
    [L, 'Design a multi-module logging framework with acknowledgements across threads', 'thread handoff, ack after write', ['lld-logger']],
    [H, 'Design a notification system', '', ['cs-notification-system']]]);
  R(S, 'microsoft-sde2-interview-experience-3', 'SDE2', '2026-03-08', [
    [H, 'Design a rate limiter', 'gateway placement, data structures, logs and monitoring', ['cs-rate-limiter']]]);
  R(S, 'microsoft-sde-2-interview-experience-1', 'SDE 2', '2026-03-04', [
    [M, 'Design a core messaging and alerting platform', 'pluggable channels, retries, loose coupling', ['lld-notification']],
    [H, 'Design a real-time collaborative application', 'state sync, conflict resolution, convergence', ['cs-google-docs']],
    [H, 'Design a distributed unique ID generator', 'uniqueness, time ordering, throughput', ['cs-unique-id-generator']]]);
  R(S, 'microsoft-sde-ii-interview-experience', 'SDE II, 5 years', '2026-03-02', [
    [L, 'Design a multi-floor parking lot', 'class structure and implementation', ['lld-parking-lot']],
    [L, 'Design undo/redo for a text editor with a history limit', 'choice of data structure']]);
  R(S, 'microsoft-swe-ii', 'SWE-II', '2026-03-02', [
    [L, 'Design a multi-level parking lot', 'a basic working implementation', ['lld-parking-lot']],
    [L, 'Design a Snake and Food game', 'strategy and factory, extensibility', ['lld-snake-game']],
    [H, 'Design a notification service', '', ['cs-notification-system']]]);
  R(S, 'microsoft-sde-2-l6162-interview-experience', 'SDE 2 (L61/62), 4 years', '2026-02-02', [
    [H, 'Design a URL shortener deployed in several regions', 'ID generation, Snowflake and base62', ['cs-url-shortener']],
    [L, 'Design the classes for a music app like Spotify', 'pseudocode only', ['lld-music-player']],
    [H, 'Where would you enforce idempotency during checkout?', 'cache plus unique index, transactions', ['cs-payment-system']]]);
  R(S, 'microsoft-sde-2-interview', 'SDE-2, 3.5 years', '2026-01-23', [
    [L, 'Design a chat application: schema, classes and client code', 'offline updates, server connection', ['cs-chat-system']],
    [H, 'Design a rate limiter', 'algorithms, components, scalability', ['cs-rate-limiter']],
    [L, 'Implement a multi-tenant rate limiter with pluggable algorithms', 'classes written in 20 minutes', ['lld-rate-limiter']]]);
  R(S, 'microsoft-sde-2-interview-experience-hyderabad-rejected', 'SDE 2, 4 years', '2026-01-16', [
    [L, 'Design a job posting service that matches recruiters and candidates', 'working code, matching logic'],
    [L, 'Design the Ludo board game', 'class design and code']]);

  R(U, 'uber-sde-ii-interview-experience-1', 'SDE II, 3 years', '2026-07-27', [
    [M, 'Design a parking lot with runnable code', 'data structures, code quality', ['lld-parking-lot']],
    [L, 'Design Uber ride hailing with runnable code', 'concurrency, Kafka failures and dead-letter queue', ['cs-uber']],
    [H, 'Alert stock users when price moves by a percentage over a rolling window', 'storage, latency', ['cs-stock-price-alerts']]]);
  R(U, 'uber-interview-experience-sde-ii-6-rounds', 'SDE II', '2026-04-20', [
    [L, 'Design a file system with wildcard search', 'extensibility, search efficiency', ['lld-file-system']],
    [H, 'Design a real-time monitoring system', 'push vs pull, time-series database, windows', ['cs-metrics-monitoring']]]);
  R(U, 'uber-sde-2-rejected', 'SDE 2', '2026-04-09', [
    [L, 'Design food-order pricing: toppings, surge, discounts and coupons', 'narrowing requirements, working code', ['lld-food-ordering']],
    [H, 'Alert users when a stock moves more than 5% from its close', 'schema, queues, at-most-once, retries', ['cs-notification-system', 'cs-stock-price-alerts']]]);
  R(U, 'uber-l4-sde-2-backend-interview-experience-offer-received', 'SDE-2 backend (L4)', '2026-03-28', [
    [M, 'Design a circuit breaker that opens on a request-count threshold', 'closed, open and half-open states, concurrency', ['lld-circuit-breaker']],
    [H, 'Track stock prices and notify subscribers of changes', 'top-K over sliding windows', ['cs-notification-system', 'cs-stock-price-alerts']]]);
  R(U, 'interview-experience-sde2-uber-nov-2025', 'SDE II', '2026-03-20', [
    [M, 'Implement mkdir, cd, ls and pwd for an in-memory file system', 'tree of folders, error handling', ['lld-file-system']],
    [H, 'Design Splitwise', 'fewest transactions, concurrent expenses, consistency', ['lld-splitwise']]]);
  R(U, 'uber-sde-2-l4-interview-2026-pending-results', 'SDE-2 (L4), 3 years', '2026-03-11', [
    [M, 'Build an in-memory Twitter: users, tweets, follows and feed', 'fan-out on write, bounded heaps', ['cs-twitter', 'cs-news-feed']],
    [H, 'Notify users about stock exchange price changes', 'Kafka vs RabbitMQ, push vs pull, thundering herd', ['cs-notification-system', 'cs-stock-price-alerts']]]);

  R(T, 'atlassian-interview-experience-p40-5-yoe-awaiting-team-match', 'P40 backend, 5 years', '2026-01-15', [
    [H, 'Find the top-K popular pages, excluding ones the user has already seen', '']]);
  R(T, 'atlassian-interview-experience-interview-experience-sde-2-backend-reject', 'SDE-2 backend', '2025-07-22', [
    [M, 'Design the classic Snake game', '', ['lld-snake-game']],
    [H, 'Design a tagging system', '']]);
  R(T, 'atlassian-p40-sde-2', 'SDE 2, 5 years', '2025-04-16', [
    [L, 'Design a ticket management system', ''],
    [H, 'Design a clickstream system, then extend it to tag management', '', ['cs-ad-click-aggregator']]]);

  R(F, 'flipkart-sde2-interview-experience-september-2026-selected', 'SDE2, 4.3 years', '2026-10-11', [
    [M, 'Build in-memory buy-now-pay-later: inventory, credit limits, orders and dues', 'race for the last unit, credit consistency, locking', ['lld-bnpl']],
    [H, 'Design a flash sale that neither oversells nor undersells', '', ['cs-flash-sale']]]);
  R(F, 'flipkart-sde-2-interview-experience-jan-2026-offline-drive-selected', 'SDE-2, 2.5 years', '2026-08-12', [
    [M, 'Build in-memory buy-now-pay-later', 'blacklisting, exceptions, a new strategy added live, UML', ['lld-bnpl']]]);
  R(F, 'flipkart-sde-2-rejected', 'SDE 2, 3.2 years', '2026-06-13', [
    [M, 'Build a gym management system using SOLID and design patterns', ''],
    [H, 'Design a coding-judge platform: problems, submissions and contests', 'non-functional requirements, schema, APIs', ['cs-coding-judge']]]);
  R(F, 'flipkart-interview-experience-sde-2-bangalore', 'SDE 2', '2026-03-04', [
    [L, 'Design the schema and search for train booking like IRCTC', '']]);
  R(F, 'flipkart-sde-2-interview-experience', 'SDE 2', '2026-02-19', [
    [M, 'Build a distributed task scheduler with dynamic load management', 'tasks arriving together, priority queue vs sorting', ['cs-job-scheduler']],
    [L, 'Design airline ticket management: entities, schema and APIs', 'flight search, booking service', ['lld-flight-booking']]]);
  R(F, 'flipkart-sde-2-interview-expierience', 'SDE-2, 2 years', '2025-10-11', [
    [M, 'Build flight booking with cheapest and fewest-hop search', 'meal filter, BFS over flights', ['lld-flight-booking']],
    [H, 'Design a coding-judge platform like LeetCode', 'entities and APIs', ['cs-coding-judge']]]);
  R(F, 'flipkart-sde-2-interview-experience-2025', 'SDE 2', '2025-07-08', [
    [M, 'Build e-commerce billing with discounts, points and levels', 'class design, swapping the database'],
    [H, 'Design a tournament racing game with a lag-free leaderboard', 'leaderboard and push latency', ['cs-leaderboard']]]);
  R(F, 'flipkart-sde-2-off-campus-bangalore', 'SDE 2, 4 years', '2025-06-28', [
    [M, 'Build hospital management with appointment booking', 'running code, trade-offs'],
    [L, 'Design an online gifting platform', 'requirements, entities, schema, APIs']]);
  R(F, 'flipkart-machine-coding-round-for-sde-2', 'SDE-2', '2025-06-22', [
    [M, 'Build food ordering with restaurant capacity and dispatch', 'restaurant selection strategy', ['lld-food-ordering']]]);
  R(F, 'flipkart-sde-2-machine-coding-library-management-system', 'SDE-2', '2025-05-10', [
    [M, 'Build an in-memory library system with FIFO reservations and fines', 'one copy per user, audit queries', ['lld-library-management']]]);

  // LeetCode Discuss posts, opened in a normal browser session and paraphrased. Reddit is not used.
  function LC(company, url, level, date, qs) {
    reports.push({ company: company, url: url, source: 'leetcode.com', level: level, date: date,
      questions: qs.map(function (q) { return { round: q[0], q: q[1], followups: q[2] || '', topics: q[3] || [] }; }) });
  }
  LC('Cohesity', 'https://leetcode.com/discuss/post/8584602/cohesity-mts-2-role-interview-experience-f4az/', 'MTS-2', '2026-10-23', [
    [H, 'Design a key-value store, and implement consistent hashing within 10 minutes', 'combined LLD and HLD round', ['cs-key-value-store', 'consistent-hashing']]]);
  LC('Cohesity', 'https://leetcode.com/discuss/post/8605041/cohesity-mts-3-interview-experience-by-v-r3np/', 'MTS-3, Bengaluru', '2026-11-08', [
    [H, 'Design an order management system', 'full 60-minute HLD round; exact discussion not shared']]);
  LC('Eightfold', 'https://leetcode.com/discuss/post/8539503/eightfold-ai-senior-engineer-by-vj_t-3fou/', 'Senior Engineer', '2026-09-25', [
    [L, 'Implement a meeting room booking system with recurring bookings', '90-minute coding round'],
    [H, 'Collect a stream of data, process it and act on it, with AI-assisted coding', 'candidate found the interviewer unhelpful']]);

  LC('Amazon', 'https://leetcode.com/discuss/post/8512004/amazon-sde2-interview-experience-oa-phon-jhvj/', 'SDE2, 3.3 years, Bangalore', '2026-09-09', [
    [H, 'Design an inventory management system for Amazon', 'one unit left and two simultaneous orders: races, locking, overselling'],
    [L, 'Design a rate limiter (hiring-manager round)', 'fixed and sliding window, token bucket, Redis, distributed limiting', ['cs-rate-limiter']]]);
  LC('Razorpay', 'https://leetcode.com/discuss/post/8382736/razorpay-sde-2-june-2026-blr-rejected-by-nuen/', 'SDE-2, Bangalore', '2026-07-07', [
    [M, 'Implement a token-bucket rate limiter, then a concurrent sliding-window version', 'two rounds, the second an extension of the first', ['cs-rate-limiter']],
    [M, 'Build an in-process background job service with leases, retries with backoff and a dead-letter queue', 'agentic-coding round: plan first, commit often, tests with concurrency']]);
  LC('SmartCoin (Olyv)', 'https://leetcode.com/discuss/post/8382688/smartcoin-olyv-sde-2-9th-june-2026-rejec-rdqi/', 'SDE-2', '2026-07-07', [
    [H, 'Design a centralised logging system', 'expected to be LLD, run as HLD'],
    [H, 'Design an email notification system', 'rejected partly for not discussing failure paths', ['cs-notification-system']]]);

  LC('Amazon', 'https://leetcode.com/discuss/post/8382886/amazon-sde-2-july-2026-accepted-by-anony-8ocs/', 'SDE-2', '2026-07-08', [
    [L, 'Design and implement a meeting room scheduler', '30-minute round'],
    [H, 'Design a device backup scheduler and restore', 'settings, files and media; restore onto a new device']]);
  LC('Microsoft', 'https://leetcode.com/discuss/post/7433909/microsoft-sde-2-india-dec-2025-rejected-myk37/', 'SDE-2, India', '2025-12-23', [
    [L, 'Build a cache service with pluggable eviction strategies', 'Strategy pattern, a full LRU strategy', ['lld-lru-cache']]]);
  LC('Microsoft', 'https://leetcode.com/discuss/post/7417317/microsoft-sde-2-interview-azure-data-fac-t1km/', 'SDE-2, 3+ years, Azure Data Factory team', '2025-12-16', [
    [L, 'Design an email classification system with classes and relations', 'then embed it into Outlook'],
    [H, 'Process a matrix too large for one machine\'s memory', 'follow-up to a grid problem']]);

  LC('Atlassian', 'https://leetcode.com/discuss/post/8646785/atlassian-sde-2-software-engineer-india-mr16h/', 'SDE-2 backend, 3 years, India', '2026-12-14', [
    [M, 'Code a logging system that filters, validates and sorts logs', 'screening round, first 30 minutes'],
    [H, 'High-level design of the same logging service', 'database, cache, microservices, load balancers; last 15 minutes'],
    [L, 'Add new APIs to a large existing codebase using an AI agent', 'follow-ups on concurrency, locking and thread safety; write tests'],
    [H, 'Design a top-K system, such as top recommended videos or tweets', 'follow-up on L4 vs L7 load balancers', ['cs-top-k']]]);

  LC('PayPay', 'https://leetcode.com/discuss/post/8657365/paypay-sde-2-interview-experience-softwa-r9ds/', 'SDE 2, 3.5 years', '2026-12-22', [
    [H, 'Design a payment gateway', 'final round, 30 minutes: overall architecture and key components', ['cs-payment-system']]]);

  /* takeUforward interview-experience posts (anonymous, unverified), opened and paraphrased 2026-12-28.
     The pages only show relative ages ("2 months ago"), so the retrieval date is recorded instead of a posting date. */
  function TU(company, slug, level, qs) {
    reports.push({ company: company, url: 'https://takeuforward.org/blogs/interview-experience/' + slug, source: 'takeuforward.org', level: level, date: '2026-12-28', dateLabel: 'retrieved 2026-12-28',
      questions: qs.map(function (q) { return { round: q[0], q: q[1], followups: q[2] || '', topics: q[3] || [] }; }) });
  }
  TU('Agoda', 'agoda-sde-2-sse', 'SDE-2, 4 years, backend', [
    [L, 'Design an ATM system: withdrawal, deposit, balance, history, account validation', 'Java, 60 minutes', ['lld-atm']],
    [H, 'Design a food delivery platform: restaurant discovery, ordering, partner assignment, live tracking', '', ['cs-food-delivery']],
    [H, 'Design WhatsApp', 'architecture round', ['cs-chat-system']]]);
  TU('Amazon', 'amazon-sde-2-interview-experience-10', 'SDE-2', [
    [L, 'Design a playlist service fed by two song sources', 'classes, interfaces, adding a third source later without big changes']]);
  TU('Amazon', 'amazon-sde-2-interview-experience-2026-l5-4-yoe', 'SDE-2 (L5), 4 years', [
    [L, 'Design a flexible discount and promotion engine', 'new discount types; eligibility by customer type, category, minimum order value'],
    [H, 'Design an online food delivery platform with order tracking', '', ['cs-food-delivery']]]);
  TU('Amazon', 'amazon-sde-2-interview-experience-7-yoe-september-2026', 'SDE-2, 7 years', [
    [L, 'Design a delivery slot booking system for a grocery service', 'customers pick and book slots'],
    [H, 'Design CoWIN, a vaccine appointment booking platform', '', ['cs-ticket-booking']]]);
  TU('Amazon', 'amazon-sde-2-interview-experience-august-2026-bangalore', 'SDE-2, Bangalore', [
    [L, 'Design an eBay-style marketplace where sellers list products and buyers purchase', 'requirements, entities, flows, APIs, class diagram']]);
  TU('Amazon', 'amazon-sde-2-interview-experience-bengaluru-rejected', 'SDE-2, Bengaluru', [
    [L, 'Design an in-memory logging system that flushes to a 96 KB flash partition', 'many modules write logs', ['lld-logger']],
    [H, 'Design a smart thermostat that receives updates over the air', 'software components, device inputs, communication']]);
  TU('Amazon', 'amazon-sde-2-interview-experience-four-yoe', 'SDE-2, 4 years', [
    [L, 'Design a food delivery and order management system', 'SOLID and the Strategy pattern', ['lld-food-ordering']],
    [H, 'Design a distributed rate limiter', '', ['cs-rate-limiter']],
    [H, 'Design Google Drive: cloud file storage and sync', '', ['cs-dropbox']]]);
  TU('Amazon', 'amazon-sde-2-interview-experience-l5-4-yoe-hyderabad', 'SDE-2 (L5), 4 years, Hyderabad', [
    [H, 'Design a cloud infrastructure cost estimation platform for sales and finance teams', 'estimates before enterprise pricing is final']]);
  TU('Amazon', 'amazon-sde-2-interview-experience-selected-bangalore', 'SDE-2, Bangalore', [
    [H, 'Design how configuration changes propagate to a fleet of devices', 'not a memorised question; follow-ups on propagation']]);
  TU('Amazon', 'amazon-sde-2-interview-experience', 'SDE-2', [
    [L, 'Design a delivery estimation service', 'rejected partly for weak requirements gathering'],
    [H, 'Design a job scheduler where jobs depend on other jobs', 'database schema', ['cs-job-scheduler']]]);
  TU('Amazon', 'amazon-sde-2-l5-interview-experience', 'SDE-2 (L5)', [
    [L, 'Design a ride matching service', ''],
    [H, 'Design Uber', '', ['cs-uber']]]);
  TU('Amazon', 'amazon-sde-ii-interview-experience-2026', 'SDE-II', [
    [H, 'Design Kindle: content delivery, reading-progress sync across devices, offline support', 'read-heavy scaling'],
    [L, 'Design a movie ticket booking system', 'movies, theatres, screens, shows, seats, payments, pricing rules', ['lld-bookmyshow']]]);
  TU('Amazon', 'i-completed-all-3-amazon-sde-2-rounds-what-happened-next', 'SDE-2', [
    [L, 'Design an agentic chatbot that answers user queries', 'ran out of time on extensions'],
    [H, 'Design smart-meter electricity monitoring with a household dashboard', '']]);
  TU('Atlassian', 'atlassian-sde-2-india-offer', 'SE-2', [
    [H, 'Store and show the friend count of a post author at view time, at larger-than-Facebook scale', 'database design for the count'],
    [H, 'Design the server assignment strategy for a collaborative document editor', '', ['cs-google-docs']],
    [H, 'Diagnose and handle an application bug causing many failed requests', '']]);
  TU('Atlassian', 'atlassian-sde-2-interview-experience-dsa-ai-lld-hld-managerial-rounds', 'SDE-2', [
    [H, 'Design a Top-K system, such as the top 10 videos, posts or tweets', 'explain how each component works, not only what it is', ['cs-top-k']]]);
  TU('Navi', 'can-you-crack-navi-sde-2-my-experience-across-5-interview-rounds', 'SDE-2', [
    [M, 'Build an expense tracker like Splitwise', '90 minutes, clean and extensible classes', ['lld-splitwise']],
    [H, 'Design a booking app for both metro and bus tickets', 'booking flow for two transport types']]);
  TU('Cashfree', 'cashfree-sde-2-interview-experience-backend-engineer-35-yoe', 'SDE-2, 3.5 years, backend', [
    [L, 'Design a Google Calendar-like meeting scheduler', 'invite many users, start and end times'],
    [H, 'Design a job scheduler that runs jobs at set times', '', ['cs-job-scheduler']]]);
  TU('Flipkart', 'flipkart-sde-2-interview-experience-2026-rounds-questions', 'SDE-2', [
    [M, 'Machine coding round followed by a review of your own code', 'OOP, interfaces, Factory and Strategy; a viva on your design choices'],
    [H, 'Hiring-manager design round at low-level depth', 'requirements, entities, schema, APIs; circuit breaker, Saga, CQRS, event-driven']]);
  TU('Flipkart', 'flipkart-sde-2-interview-experience-2026-selected', 'SDE-2', [
    [M, 'Build a buy-now-pay-later system with an in-memory store', 'then an evaluation round on extensibility', ['lld-bnpl']],
    [H, 'Design a flash sale that runs about 15 minutes under huge traffic', 'concurrent purchases, accurate inventory', ['cs-flash-sale']]]);
  TU('Flipkart', 'flipkart-sde-2-interview-experience-selected', 'SDE-2', [
    [M, 'Design and implement an online auction system', '90 minutes, submit as ZIP; sample and hidden tests, then requirement changes']]);
  TU('Flipkart', 'flipkart-sde-2-interview-experience-september-2026-selected', 'SDE-2', [
    [M, 'Design and implement a vehicle rental service like Zoomcar', 'review round probed concurrency choices'],
    [H, 'Design event ticket booking when thousands try to book seats at once', '', ['cs-ticket-booking']]]);
  TU('Groww', 'groww-sde-2-interview-experience-3-yoe-bangalore', 'SDE-2, 3 years', [
    [M, 'Design an elevator system for a tech park', '2 hours', ['lld-elevator']]]);
  TU('HashedIn', 'hashedin-sde-2-interview-experience', 'SDE-2', [
    [H, 'Design a URL shortener', '', ['cs-url-shortener']],
    [L, 'Design a notification system', '', ['lld-notification']],
    [L, 'Design and implement an LRU cache with O(1) get and put', 'HashMap plus doubly linked list', ['lld-lru-cache']]]);
  TU('Hiver', 'hiver-sde-2-interview-experience-bengaluru', 'SDE-2', [
    [L, 'Design a parking lot system', 'vehicle types, slots, entry and exit', ['lld-parking-lot']]]);
  TU('Booking.com', 'how-i-got-an-sde-2-offer-at-bookingcom', 'SDE-2', [
    [H, 'Design a food delivery system with rider-to-user delivery dynamics', '90 minutes; scalability, real-time data, concurrency', ['cs-food-delivery']]]);
  TU('Unnamed company', 'i-cleared-the-resume-round-but-got-rejected-after-this-system-design-interview', 'SDE-2', [
    [H, 'Design a feature flag system to toggle features in production without deploying', 'two main components expected']]);
  TU('JPMorgan Chase', 'jpmorgan-chase-sde-ii-interview-experience-2026', 'SDE-II', [
    [H, 'Pick an application you built and design it end to end', 'components, database, request flow, key decisions']]);
  TU('Kotak', 'kotak-sde-2-backend-interview-experience', 'SDE-2, backend', [
    [L, 'Design a food delivery system: schema, APIs, design patterns', 'order, restaurant, delivery assignment, tracking', ['cs-food-delivery', 'lld-food-ordering']],
    [H, 'Distributed-systems questions on failures and consistency', 'how to implement distributed locks', ['distributed-locks']]]);
  TU('Kotak', 'kotak-sde-ii-backend-interview-experience', 'SDE-II, backend', [
    [L, 'Design a Zomato-like food delivery app with a class diagram', 'which design pattern fits where', ['lld-food-ordering']]]);
  TU('Licious', 'licious-sde-2-backend-engineer-interview-experience', 'SDE-2, backend', [
    [M, 'Build an in-memory order management service: create, update status, track', '90 minutes'],
    [H, 'Design a high-throughput food ordering backend', '60 minutes']]);
  TU('Meesho', 'meesho-backend-sde-2-hiring-experience-5-rounds', 'SDE-2, backend', [
    [M, 'Design a Blinkit-like application', 'design patterns; changing requirements without big rewrites'],
    [H, 'Design a Twitter-like news feed', 'APIs and database schema', ['cs-news-feed', 'cs-twitter']]]);
  TU('OnePay', 'onepay-interview-experience-sde-2', 'SDE-2', [
    [H, 'Design a messaging app at implementation depth', 'schema for users, conversations, messages; send and history APIs; edge cases', ['cs-chat-system']]]);
  TU('PhonePe', 'phonepe-sde-2-backend-interview-experience-4-rounds', 'SDE-2, backend', [
    [M, 'Build a to-do list application with a proper low-level design', 'followed by a code-review style discussion'],
    [H, 'Design a Shazam-like song identification system', '']]);
  TU('Salesforce', 'salesforce-sde-2-backend-engineer-interview-experience-selected', 'SDE-2, backend', [
    [L, 'Design a notification system', 'Strategy and Factory, retry mechanism, new channels', ['lld-notification']],
    [H, 'Design a distributed job scheduler for millions of jobs', 'APIs and schemas', ['cs-job-scheduler']]]);
  TU('Slice', 'slice-sde-2-interview-experience-rejected', 'SDE-2', [
    [H, 'Design a rate limiter', 'components and trade-offs', ['cs-rate-limiter']]]);
  TU('Slice', 'slice-sde-2-interview-experience', 'SDE-2, 3 to 4 years', [
    [H, 'Design a BookMyShow-like ticket booking platform', '', ['cs-ticket-booking']]]);
  TU('Spyne AI', 'spyneai-sde-2-interview-experience-gurugram', 'SDE-2, Gurugram', [
    [L, 'Design and implement a configurable rate limiter', 'tracking requests; behaviour as traffic grows', ['lld-rate-limiter']],
    [H, 'Design a notification microservice', '', ['cs-notification-system']]]);
  TU('Syfe', 'syfe-sde-2-backend-engineer-india-2026-rejected', 'SDE-2, backend', [
    [L, 'Design a parking lot with vehicle types, spot allocation, tickets and exit', 'class design, patterns, code one method', ['lld-parking-lot']],
    [H, 'Design a ChatGPT-like application with an authentication flow', 'WebSockets vs SSE, SQL vs NoSQL, caching'],
    [H, 'Design an e-commerce flash sale that notifies millions of users', 'CTO round on scalability and non-functional needs', ['cs-flash-sale', 'cs-notification-system']]]);
  TU('Tekion', 'tekion-sde-2-interview-experience-june-2026-selected', 'SDE-2', [
    [L, 'Build a TTL-based caching library', 'clean classes and patterns, no need to run code', ['lld-lru-cache']],
    [H, 'Design a BookMyShow-like ticket booking platform', 'two users, same seat; locking and payment edge cases', ['cs-ticket-booking']]]);
  TU('Tesco', 'tesco-interview-experience-system-design-problem', 'Senior engineer', [
    [H, 'Design a coupon management system: admins create, users search, claim and redeem', 'includes API design']]);
  TU('Uber', 'uber-sde-2-backend-engineer-interview-experience', 'SDE-2, backend', [
    [H, 'Design a real-time food delivery tracking system like Uber Eats', '', ['cs-food-delivery']]]);
  TU('Uber', 'uber-sde-2-interview-experience-2026-rejected', 'SDE-2', [
    [H, 'Design a chat application like Gemini', '', ['cs-chat-system']]]);
  TU('Uber', 'uber-sde-ii-lld-interview-experience-premium-cab-hailing', 'SDE-II', [
    [L, 'Design a premium cab-hailing service (Uber Black)', 'hard part was concurrent requests and changing requirements', ['cs-uber']]]);
  TU('Ninja Van', 'ninja-van-sde-2-interview-experience-selected', 'SDE-2', [
    [H, 'Draw and explain a Kafka and worker based microservices design (online assessment)', 'discussed again in the first round']]);
  TU('Nykaa', 'nykaa-sde-ii-android-interview-experience', 'SDE-II, Android', [
    [H, 'Design cart and filter features for a mobile app with real-time updates', 'MVVM, where the API call lives']]);

  SDH.addReports(reports);
})();
