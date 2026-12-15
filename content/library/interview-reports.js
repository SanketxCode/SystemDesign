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

  SDH.addReports(reports);
})();
