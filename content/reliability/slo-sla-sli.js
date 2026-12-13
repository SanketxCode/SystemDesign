SDH.addTopic({
  id: 'slo-sla-sli',
  track: 'reliability',
  kind: 'concept',
  title: 'SLI, SLO, SLA & Error Budgets',
  subtitle: 'Say precisely how reliable a service must be, measure it from the user side, and treat the gap to 100 percent as a budget you can spend.',
  level: 2,
  minutes: 30,
  importance: 2,
  tags: ['sli', 'slo', 'sla', 'error-budget', 'burn-rate', 'sre', 'alerting'],
  prereqs: ['availability-nines'],
  related: ['observability', 'failure-modes-spof', 'deployment-strategies', 'capacity-planning', 'chaos-engineering', 'timeouts-load-shedding', 'retries-backoff-jitter'],
  summary: "An SLI is a measurement of service quality (for example the fraction of requests that succeed in under 300 ms). An SLO is the target for that measurement over a window (99.9 percent over 30 days). An SLA is a contract that attaches consequences to missing a target. The gap between the SLO and 100 percent is an error budget that teams spend on releases and risk, and burn-rate alerts tell you how fast the budget is vanishing.",
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: stop arguing about "reliable enough"',
      blocks: [
        { t: 'p', text: "A product team wants to ship a risky feature every week. The operations team wants a code freeze because last month's outage was embarrassing. Each side has a feeling about reliability and neither has a number, so the argument is political: whoever shouts louder or outranks the other wins. Meanwhile the real question, would users notice and care, goes unanswered." },
        { t: 'p', text: "Service level objectives replace the feeling with an agreement. The team writes down **what good looks like from the user's side**, decides **how often it is allowed to be bad**, and measures it continuously. If the service has been better than the target, there is spare risk to spend on shipping faster. If it has been worse, reliability work takes priority. The number settles the argument because both sides agreed to it in advance." },
        { t: 'callout', kind: 'analogy', title: 'A monthly data plan', text: "An error budget works like a monthly mobile data allowance. A 99.9 percent target is a plan that permits a small amount of failure per month. You can spend it on planned risks (a big migration, a feature launch, an experiment) or lose it to bad luck. When it is nearly empty you stop spending on optional things. At the start of the next window it refills." },
        { t: 'h', text: 'Why 100 percent is the wrong target' },
        { t: 'p', text: "Each extra nine multiplies cost and slows change (see [[availability-nines]]), while users cannot perceive the difference once the service is more reliable than the networks, devices and other services between them and it. A target of 100 percent also means any change is forbidden, since every change carries some risk. Choosing 99.9 instead of 100 is not laziness, it is the decision that **frees the team to ship**. The Google SRE book builds an entire operating model on this point, and it is one of the most useful ideas to bring into an interview." },
        { t: 'h', text: 'The three terms' },
        { t: 'table', head: ['Term', 'Stands for', 'What it is', 'Example'], rows: [
          ['SLI', 'Service level indicator', 'A quantitative measurement of one aspect of service quality, normally a ratio of good events to valid events.', 'Proportion of HTTP requests that return non-5xx in under 300 ms'],
          ['SLO', 'Service level objective', 'A target value or range for an SLI over a window. Internal; set by engineering and product.', '99.9% of requests are good, measured over a rolling 30 days'],
          ['SLA', 'Service level agreement', 'A contract with customers that defines SLOs and the consequences (refunds, credits) of missing them.', 'If monthly availability is below 99.5%, the customer gets 10% credit']
        ], caption: 'SLI is the measurement, SLO is the goal, SLA is the legal promise with a penalty. Most internal services need SLIs and SLOs and no SLA at all.' }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How it works: from user journey to SLI to SLO',
      blocks: [
        { t: 'p', text: "The workflow has five steps: identify what users care about, define an SLI that measures it, pick an SLO, turn the leftover into an error budget, and alert on its burn." },
        { t: 'steps', title: 'Setting an SLO', items: [
          { title: '1. List critical user journeys', text: "Not services: journeys. \"Search for a product\", \"place an order\", \"play a video\", \"upload a photo\". Pick the few that matter most to users and revenue. A hundred internal metrics do not map to user happiness; five journeys do." },
          { title: '2. Choose SLIs per journey', text: "Define each as good events divided by valid events. Measure as close to the user as practical: at the load balancer, in the API gateway, or from client telemetry or synthetic probes, not inside the service process that might already be wedged." },
          { title: '3. Set the SLO from history and need', text: "Look at what the service actually delivers today and what users tolerate. Start slightly below current performance so you can meet it, and tighten later. Avoid copying competitors or choosing a round number out of ambition." },
          { title: '4. Compute the error budget and agree what happens when it is spent', text: "Budget = 1 - SLO. Write an error-budget policy that says in advance what the team does at each level of consumption, such as 50 percent and 100 percent: for example freeze risky releases and prioritise reliability work." },
          { title: '5. Alert on budget burn, review regularly', text: "Page when the budget is burning fast enough to be exhausted soon, ticket when it is burning slowly. Review SLOs quarterly: are they still the right ones?" }
        ] },
        { t: 'h', text: 'Choosing good SLIs' },
        { t: 'p', text: "Different kinds of system need different indicators. A useful list, roughly following the Google SRE book:" },
        { t: 'table', head: ['System type', 'SLI', 'Definition (good / valid)', 'Notes'], rows: [
          ['Request/response API', 'Availability', 'Requests with a successful response / all valid requests', 'Decide whether 4xx count (usually the client\'s fault, so exclude them from valid or from bad) and whether timeouts count as failures (yes).'],
          ['Request/response API', 'Latency', 'Requests served faster than X ms / all valid requests', 'Use a threshold per percentile target, such as 95% under 300 ms and 99% under 1 s. Never an average.'],
          ['Pipeline, batch or stream processing', 'Freshness', 'Data updated in the last N minutes / all data or time windows', 'Also throughput and end-to-end latency. A search index that is 6 hours stale is "up" but wrong.'],
          ['Pipeline', 'Correctness', 'Records processed correctly / all records', 'Needs a way to check, such as a known-good probe dataset.'],
          ['Storage', 'Durability', 'Objects readable after a period / objects stored', 'Rarely measurable directly; inferred from design and audits.'],
          ['Anything with partial results', 'Coverage', 'Fraction of data or shards actually served per request', 'Catches degradation where requests succeed but return incomplete data.']
        ], caption: 'Prefer SLIs that behave like "proportion of events that were good". They compose, they map directly onto error budgets, and they are easy to alert on.' },
        { t: 'h', text: 'Why latency SLIs use percentiles, not averages' },
        { t: 'p', text: "Suppose 1000 requests: 990 take 100 ms and 10 take 8 seconds. The mean is 179 ms and looks fine, yet 1 percent of users waited 8 seconds. A percentile statement such as \"99.5 percent of requests complete in under 500 ms\" exposes that tail. Tails matter because a user session makes many requests, and because a fan-out request that calls 20 backends is as slow as its slowest one ([[timeouts-load-shedding]], hedging). Two practical rules: record latency as a **histogram** (counts per bucket) so percentiles can be computed over any window and aggregated across servers, and **never average percentiles** across hosts. The p99 of two machines is not the mean of their p99s." },
        { t: 'h', text: 'Worked example: an order API' },
        { t: 'table', head: ['SLI', 'SLO', 'Window'], rows: [
          ['Availability: non-5xx responses / valid requests at the load balancer', '99.9%', '30 days rolling'],
          ['Latency: requests under 400 ms / valid requests', '99% (p99 below 400 ms)', '30 days rolling'],
          ['Freshness of order-status page: status updated within 60 s of change', '99.5%', '30 days rolling']
        ], caption: 'Three SLOs for one journey. Each has an independent budget; exhausting any of them counts.' },
        { t: 'h', text: 'Error budget arithmetic' },
        { t: 'calc', title: 'Error budget for a 99.9% SLO over 30 days', lines: [
          { label: 'Error budget fraction', expr: '1 - 0.999', result: '0.1%' },
          { label: 'Window in minutes', expr: '30 x 24 x 60', result: '43,200 min' },
          { label: 'Time-based budget (full outage equivalent)', expr: '43,200 x 0.001', result: '43.2 min' },
          { label: 'Traffic: 1,000,000 requests per day', expr: '30 x 1,000,000', result: '30,000,000 requests' },
          { label: 'Request-based budget', expr: '30,000,000 x 0.001', result: '30,000 failed requests' },
          { label: 'A bad deploy fails 20% of requests for 15 minutes (average rate is 1,000,000 / 1440 = ~694 requests per minute)', expr: '694 x 15 x 0.2', result: '~2,080 failures = 6.9% of budget' },
          { label: 'A full outage of 10 minutes', expr: '10 / 43.2', result: '23% of budget' }
        ], note: "Request-based accounting is fairer: a 20 percent partial failure costs a fifth of what a full outage does. Notice also that a few small incidents quietly eat the budget. A budget is a planning tool: if a risky migration might cost 10 percent of it, you can decide with eyes open." },
        { t: 'h', text: 'SLO versus SLA, and why the SLO is stricter' },
        { t: 'p', text: "An **SLA** is a business and legal document. Customers get credits or termination rights if the provider falls below it. A sensible provider sets its internal SLO **tighter** than the SLA, for instance SLO 99.95 percent against SLA 99.9 percent, so that the team is alerted and acts before a penalty is incurred. The SLA is also deliberately conservative: it only needs to promise what the company is nearly certain to meet, and it is usually written about aggregated, externally measurable behaviour. Most services inside a company never have an SLA; they have an SLO that matters because other teams' SLOs depend on it." },
        { t: 'diagram', dir: 'LR', caption: 'From measurement to consequence. The SLI feeds the SLO, the SLO defines the error budget, the budget drives policy; the SLA sits outside as a looser contractual promise.', nodes: [
          { id: 'sli', label: 'SLI', kind: 'service', sub: 'good / valid events' },
          { id: 'slo', label: 'SLO', kind: 'service', sub: '99.9% over 30d' },
          { id: 'budget', label: 'Error budget', kind: 'service', sub: '0.1% = 43 min' },
          { id: 'policy', label: 'Policy', kind: 'worker', sub: 'freeze or ship' },
          { id: 'alert', label: 'Burn-rate alerts', kind: 'worker' },
          { id: 'sla', label: 'SLA', kind: 'external', sub: 'looser, with penalties' }
        ], edges: [
          { from: 'sli', to: 'slo', label: 'compare to target' },
          { from: 'slo', to: 'budget', label: '1 - SLO' },
          { from: 'budget', to: 'policy', label: 'remaining' },
          { from: 'budget', to: 'alert', label: 'burn rate' },
          { from: 'slo', to: 'sla', label: 'stricter than', dashed: true }
        ] }
      ]
    },
    {
      id: 'burn-rate',
      title: 'Burn-rate alerting: paging when it matters',
      blocks: [
        { t: 'p', text: "Old-style alerting fires when a symptom crosses a threshold, such as \"error rate above 1 percent for 5 minutes\". It has two problems. It does not know how much budget is at stake, so it pages for blips that cost nothing and misses slow leaks that quietly bankrupt the budget. And choosing the threshold is guesswork. **Burn-rate alerting** ties the alert directly to the budget." },
        { t: 'p', text: "**Burn rate** is how fast you are consuming budget compared with the rate that would exactly use it up by the end of the window. Burn rate = observed error rate / allowed error rate (1 - SLO). A burn rate of 1 means you will finish the window with exactly zero budget. A burn rate of 10 means you will be out in a tenth of the window." },
        { t: 'calc', title: 'Burn rates for a 99.9% SLO over 30 days (720 hours)', lines: [
          { label: 'Allowed error rate', expr: '1 - 0.999', result: '0.1%' },
          { label: 'Observed error rate 0.1%', expr: '0.1 / 0.1', result: 'burn rate 1: budget lasts exactly 30 days' },
          { label: 'Observed error rate 1%', expr: '1 / 0.1', result: 'burn rate 10: budget gone in 3 days' },
          { label: 'Observed error rate 1.44%', expr: '1.44 / 0.1', result: 'burn rate 14.4: gone in 50 hours' },
          { label: 'Budget consumed in 1 hour at burn rate 14.4', expr: '14.4 x 1 / 720', result: '2% of the 30-day budget' },
          { label: 'Budget consumed in 6 hours at burn rate 6', expr: '6 x 6 / 720', result: '5% of the budget' },
          { label: 'Budget consumed in 3 days at burn rate 1', expr: '1 x 72 / 720', result: '10% of the budget' },
          { label: 'Total outage (100% errors)', expr: '100 / 0.1', result: 'burn rate 1000: budget gone in 43 minutes' }
        ], note: "Burn rate converts \"how bad\" and \"for how long\" into one number that means the same thing for every SLO, so the same alert logic works for a 99 percent and a 99.99 percent service." },
        { t: 'sequence', caption: 'A burn-rate alert end to end: the alert is evaluated on the metrics, routed to a human, and the budget state feeds the release decision.', actors: [{ id: 'app', label: 'Service' }, { id: 'prom', label: 'Metrics store' }, { id: 'am', label: 'Alert manager' }, { id: 'oc', label: 'On-call engineer' }], steps: [
          { from: 'app', to: 'prom', text: 'Request counters and latency histograms', note: 'scraped or pushed continuously' },
          { from: 'prom', to: 'prom', text: 'Evaluate: error ratio over 1h and 5m above 14.4 x budget rate?' },
          { from: 'prom', to: 'am', text: 'Fire CheckoutHighBurnRate' },
          { from: 'am', to: 'oc', text: 'Page with SLO, burn rate and dashboard link' },
          { from: 'oc', to: 'app', text: 'Roll back or mitigate', note: 'correlate with the latest deploy first' },
          { from: 'prom', to: 'am', text: 'Both windows drop below threshold: resolve', dashed: true }
        ] },
        { t: 'h', text: 'Multiwindow, multi-burn-rate alerts' },
        { t: 'p', text: "The Google SRE Workbook recommends combining several alert tiers, each with a long window (to ensure the event is significant) and a short window (to ensure it is still happening, so the alert resets quickly after recovery). A commonly cited set for a 30-day window:" },
        { t: 'table', head: ['Severity', 'Burn rate', 'Long window', 'Short window', 'Budget consumed when it fires', 'Action'], rows: [
          ['Page', '14.4', '1 hour', '5 minutes', '2%', 'Wake someone up: a severe incident is under way'],
          ['Page', '6', '6 hours', '30 minutes', '5%', 'Significant ongoing problem; respond promptly'],
          ['Ticket', '1', '3 days', '6 hours', '10%', 'Slow leak; fix in business hours']
        ], caption: 'Short window is about one twelfth of the long window. These values are a tested starting point from the SRE Workbook, not a law; tune them to your SLO and traffic.' },
        { t: 'code', lang: 'yaml', caption: 'Prometheus-style alert rule for the 14.4x tier of a 99.9% SLO. Both the 1-hour and 5-minute error ratios must exceed 14.4 x 0.001.', code: "groups:\n  - name: checkout-slo\n    rules:\n      - alert: CheckoutHighBurnRate\n        expr: |\n          (\n            sum(rate(http_requests_total{job=\"checkout\",code=~\"5..\"}[1h]))\n              / sum(rate(http_requests_total{job=\"checkout\"}[1h]))\n          ) > (14.4 * 0.001)\n          and\n          (\n            sum(rate(http_requests_total{job=\"checkout\",code=~\"5..\"}[5m]))\n              / sum(rate(http_requests_total{job=\"checkout\"}[5m]))\n          ) > (14.4 * 0.001)\n        labels:\n          severity: page\n        annotations:\n          summary: \"Checkout burning error budget 14x too fast\"" },
        { t: 'p', text: "In practice teams generate these rules from an SLO definition using tools such as Sloth or Pyrra for Prometheus, or use built-in SLO features in observability platforms such as Datadog, Grafana or Nobl9 (check each tool's current documentation). The key idea survives any tool: alert on the **rate of budget consumption**, not on raw thresholds ([[observability]])." },
        { t: 'callout', kind: 'tip', title: 'Low-traffic services', text: "At 10 requests per hour, one failure is a 10 percent error rate and burn-rate alerts would flap constantly. Options: aggregate over longer windows, lower the SLO resolution, add synthetic traffic that probes the service, or combine several small services into one SLO. Do not pick a number that a single failed request can break in a quiet hour." }
      ]
    },
    {
      id: 'policy',
      title: 'Using the error budget: the policy that makes it real',
      blocks: [
        { t: 'p', text: "An SLO with no consequences is a dashboard decoration. The mechanism that gives it teeth is an **error-budget policy**, agreed beforehand by engineering, product and (for critical services) management. It says what happens in each state of the budget." },
        { t: 'table', head: ['Budget state', 'Policy example'], rows: [
          ['More than 50% remaining', 'Normal velocity. Risky launches, migrations and experiments allowed. Consider tightening the SLO if you have not used any budget for several quarters: you may be over-investing.'],
          ['Less than 50% and trending down', 'Extra review for risky changes, prefer canaries and slower rollouts ([[deployment-strategies]]), prioritise the top reliability bugs.'],
          ['Exhausted', 'Freeze non-critical feature releases until the service is back within SLO, only reliability fixes and security patches ship; postmortem for the incidents that burned it.'],
          ['One incident burned over 20% of the budget', 'A postmortem is mandatory and must produce at least one prioritised reliability action item.']
        ], caption: 'The exact numbers are team choices. What matters is that they were agreed in advance and are followed.' },
        { t: 'p', text: "The budget also reframes reliability as a shared resource. Product wants velocity, SRE wants stability, and the budget is the exchange rate between them. Releases that are safer (smaller changes, canaries, feature flags) cost less budget per change, so the team that invests in deployment safety can ship more often within the same SLO." },
        { t: 'h', text: 'How SLOs compose across services' },
        { t: 'p', text: "A service that makes hard calls to dependencies cannot be more available than they are (see the series math in [[availability-nines]]). So SLOs form a graph. If your service promises 99.9 percent and depends on three hard dependencies that each promise 99.9 percent, you will land near 99.6 percent unless you degrade gracefully. This pushes teams to negotiate: ask dependency owners for a tighter SLO, add caching or fallbacks, or lower your own promise. Using the dependencies' SLOs as inputs to design review is one of the best practical applications of this topic." },
        { t: 'h', text: 'Windows: rolling versus calendar' },
        { t: 'compare', title: 'Window choice', items: [
          { name: 'Rolling window (last 28 or 30 days)', pros: ['Smooth: no cliff at the end of the month when the budget suddenly resets.', 'Matches user memory: a bad incident 3 weeks ago still counts.'], cons: ['Budget returns gradually, so recovery from a deep hole is slow.', 'Harder to explain in a contract.'], useWhen: 'Internal SLOs and operational decisions. This is the default recommendation.' },
          { name: 'Calendar window (per month or quarter)', pros: ['Aligns with SLA billing and reports.', 'A clean reset gives motivation.'], cons: ['Behaviour changes at the boundary: teams hold back risky changes late in the month and rush them after the reset.', 'A bad day on the 29th is forgotten on the 1st.'], useWhen: 'Contractual SLAs and finance-facing reporting.' }
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and what to avoid',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Too many SLOs.** If everything is an SLO then nothing is. Two to five per user journey is typical. A dashboard of 80 SLOs is a monitoring exercise, not an agreement.",
          "**SLOs that are too tight.** A 99.99 percent SLO on a service whose dependencies deliver 99.9 percent is a promise to be paged constantly. It also kills velocity, since the budget is only 4.3 minutes a month.",
          "**SLOs that are too loose.** If users are unhappy while the SLO is green, the SLI is measuring the wrong thing (for example it counts only HTTP 500 while the app returns 200 with an error body, or it measures server time and ignores a broken CDN). Treat unhappy users with a green dashboard as a bug in the SLI.",
          "**SLIs measured at the wrong place.** Server-side metrics miss requests that never arrive (DNS failures, TLS errors, the load balancer dropping). Prefer the edge, client telemetry and synthetic probes, and ideally combine them.",
          "**Counting everything as a failure.** Exclude invalid traffic (malformed requests, scanners, client 4xx caused by the caller) from the denominator or the budget, or you cannot tell your errors from other people's.",
          "**Making the SLA equal to the SLO.** Then every miss triggers a penalty and there is no early warning zone."
        ] },
        { t: 'h', text: 'The bigger organisational payoff' },
        { t: 'p', text: "SLOs also direct attention. A team looking at three user-facing SLOs will spend a quarter on what moves them: faster rollbacks, fixing the noisy dependency, adding a cache. A team with no SLO spends the quarter on the most recent incident. And a budget that is consistently unspent is information too: it suggests the target is too high for what users need, and that you should ship faster or run less redundancy." }
      ]
    },
    {
      id: 'real-world',
      title: 'In real systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Google.** The SRE book (chapters on Service Level Objectives and Embracing Risk) and the SRE Workbook (Implementing SLOs, Alerting on SLOs) are the canonical sources. Google's practice includes error-budget policies that gate launches and the multiwindow burn-rate alerts described above.",
          "**Cloud provider SLAs.** The major cloud providers publish per-service SLAs, typically with monthly uptime percentages and service-credit tiers (partial refunds) when missed. Internally, providers run much tighter SLOs, which is the SLO-stricter-than-SLA principle in action. Read the current terms for specifics.",
          "**Tooling.** Prometheus with Alertmanager and Grafana for metrics and alerts; Sloth or Pyrra to generate multiwindow burn-rate rules; commercial platforms such as Datadog, Nobl9 and others offer SLO objects and error-budget views. All rely on solid underlying telemetry ([[observability]]).",
          "**Link to deploys.** Many organisations connect budget state to the delivery pipeline: automated canary analysis rolls back when the canary burns budget faster than baseline, and some pipelines block promotion when the budget is exhausted ([[deployment-strategies]])."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "SLOs rarely start an interview but they are a strong way to finish a design discussion about reliability: \"how would you know it is working, and how would you decide when to stop shipping?\" They also appear in behavioural-leaning system questions at SDE-2 and above." },
        { t: 'callout', kind: 'interview', title: 'The 30-second spoken answer', text: "\"An SLI is a measurement, like the fraction of requests that succeed in under 300 milliseconds, measured at the load balancer. An SLO is the target for it, say 99.9 percent over a rolling 30 days, which leaves an error budget of 0.1 percent, about 43 minutes. An SLA is the contract with penalties and is looser than the SLO. I would alert on burn rate, for example page if we are burning budget 14 times too fast over one hour and five minutes, and use the remaining budget to decide whether we ship risky changes or freeze and fix reliability.\"" },
        { t: 'h', text: 'Follow-ups to expect' },
        { t: 'list', ordered: false, items: [
          "**\"What SLIs would you pick for a video streaming service / a payments API / a data pipeline?\"** Streaming: playback start success and start latency, rebuffer ratio. Payments: successful, correct, idempotent completion rate and p99 latency, plus durability of the ledger. Pipeline: freshness and correctness. State the denominator.",
          "**\"Why not alert when error rate exceeds 1 percent?\"** It ignores duration and budget: a 1 percent rate for 30 seconds is harmless and 0.2 percent for a day may be a budget killer. Burn-rate tiers capture both, with short windows for fast reset.",
          "**\"What do you do when the budget is gone?\"** Freeze launches, spend effort on reliability, run postmortems; this must be agreed beforehand with product.",
          "**\"Your service meets its SLO but users complain.\"** The SLI is wrong or measured at the wrong place; check client-side experience, tail latency, partial failures and coverage."
        ] },
        { t: 'callout', kind: 'sde2', title: 'What SDE-2 answers add', text: "Name the denominator and where it is measured. Use percentiles from histograms, not averages. Explain why the SLO is stricter than the SLA. Describe burn-rate alerting with short and long windows. Connect SLOs to dependency math and to release decisions. This shows operational maturity, not memorised definitions." }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Averaging percentiles.** The mean of per-host p99 values is not the fleet p99. Aggregate histogram buckets, then compute the percentile.",
          "**Average latency as the SLI.** It hides tails. Use the proportion of requests under a threshold.",
          "**Setting the SLO to whatever you currently achieve and never revisiting it.** If the budget is never used you are over-investing; if it is always gone, the SLO is not credible or reliability work is not happening.",
          "**No policy.** A budget with no agreed consequence changes nothing. Get product agreement before the first incident.",
          "**Alert fatigue from raw thresholds.** Replace several noisy cause-based alerts with a small number of symptom-based, burn-rate alerts ([[observability]]).",
          "**Ignoring retries when measuring.** Client retries can hide failures from the SLI (the retry succeeded) while load triples behind the scenes. Measure per attempt at the server and per user-visible outcome at the client ([[retries-backoff-jitter]]).",
          "**Forgetting dependency SLOs.** Your SLO is bounded by your hard dependencies unless you degrade gracefully ([[availability-nines]], [[circuit-breaker-bulkhead]]).",
          "**Treating the SLA as an engineering target.** The SLA is the minimum you cannot go below, not the goal."
        ] }
      ]
    }
  ],
  takeaways: [
    "SLI is a measurement (good events / valid events), SLO is the target for it over a window, SLA is a contract with consequences and is looser than the SLO.",
    "Pick SLIs from critical user journeys and measure near the user: request success rate, latency as the proportion of requests under a threshold, freshness and correctness for pipelines.",
    "Error budget = 1 - SLO. At 99.9 percent over 30 days that is 0.1 percent: 43.2 minutes of full outage or 30,000 failed requests out of 30 million.",
    "Burn rate = observed error rate / allowed error rate. Page on multiwindow burn-rate tiers (for example 14.4x over 1 hour and 5 minutes, 6x over 6 hours), ticket on slow burn.",
    "The error-budget policy is what gives SLOs force: ship while budget remains, freeze risky changes and fix reliability when it is spent.",
    "Never use averages for latency and never average percentiles across hosts; use histograms.",
    "A service's achievable SLO is bounded by its hard dependencies, so negotiate dependency SLOs and degrade gracefully."
  ],
  interviewQuestions: [
    { q: 'Define SLI, SLO and SLA, and give an example set for a checkout API.', level: 'SDE-2', hint: 'Measurement, target, contract.', answer: [
      'SLI: proportion of checkout requests returning non-5xx within 400 ms, measured at the load balancer. SLO: 99.9 percent over rolling 30 days, error budget 0.1 percent (43 min). SLA: contractual 99.5 percent monthly uptime with credits.',
      'The SLO is stricter than the SLA so that you react before penalties apply.',
      'Choose SLIs from user journeys (availability, latency percentile, perhaps correctness of order totals), not from CPU or memory.',
      'Exclude invalid requests from the denominator and decide how timeouts and retries are counted.'
    ] },
    { q: 'The error rate for your 99.9% SLO jumps to 2 percent for 30 minutes. How serious is it and how would your alerting have behaved?', level: 'SDE-2', hint: 'Compute burn rate and budget consumed.', answer: [
      'Burn rate = 2% / 0.1% = 20. Budget consumed = 20 x 0.5 h / 720 h = about 1.4 percent of the monthly budget, but at that rate the budget would be gone in 36 hours.',
      'The 14.4x tier (1-hour and 5-minute windows) needs the 1-hour average above 1.44 percent. At 2 percent that takes about 43 minutes, so a 30-minute incident (1-hour average 1.0 percent) would not page, and the 6x tier stays quiet too. That is by design: the incident cost only about 1.4 percent of budget. A sharper spike such as 20 percent errors would page within a few minutes.',
      'The short window makes the alert clear quickly after recovery; the long window avoids paging for a 30-second blip.',
      'Decide the response: roll back the last deploy if correlated, check dependencies, and note budget consumption for the policy.'
    ] },
    { q: 'Your SLO dashboard is green but customers are complaining about slowness. What do you investigate?', level: 'SDE-2', hint: 'Is the SLI the right one, measured in the right place?', answer: [
      'Check whether latency is in the SLI at all and whether the threshold matches user expectations; availability-only SLOs miss slow responses.',
      'Check where it is measured: server-side time excludes network, CDN, DNS and client rendering; add edge, synthetic and real-user monitoring.',
      'Look at percentiles beyond p99 and at per-segment breakdowns (region, tenant, endpoint): an aggregate can hide a hot segment.',
      'Look for retries masking failures, and for partial results returned as successes (coverage).'
    ] },
    { q: 'How do error budgets resolve the conflict between shipping speed and reliability?', level: 'SDE-2', hint: 'A shared, pre-agreed currency.', answer: [
      'Budget = 1 - SLO is the amount of unreliability the business has accepted. It turns the argument into a measurable quantity both sides agreed to.',
      'While budget remains, product can ship and take risks; when it is spent, reliability work takes priority, enforced by a pre-agreed policy.',
      'It also rewards safer delivery: smaller changes and canaries cost less budget, so the team ships more within the same SLO.',
      'If the budget is never used, the SLO is probably too tight or the team too cautious.'
    ] }
  ],
  quiz: [
    { q: 'A service has a 99.95% SLO over a 30-day window. About how much full-outage time does its error budget allow?', options: ['4.3 minutes', '21.6 minutes', '43.2 minutes', '7.2 hours'], answer: 1, explain: '0.05% of 43,200 minutes is 21.6 minutes. 4.3 minutes belongs to 99.99%, 43.2 minutes to 99.9%, 7.2 hours to 99%. The easiest way to avoid slips is to compute (1 - SLO) x 43,200 each time rather than remembering the table.' },
    { q: 'The error rate is 0.5% for a service with a 99.9% SLO. What is the burn rate and what does it imply?', options: ['0.5; budget lasts twice the window', '5; the budget would be exhausted in a sixth of the window, about 6 days of a 30-day window', '50; the budget lasts less than a day', '5; the SLO is already violated for the month'], answer: 1, explain: 'Burn rate = 0.5% / 0.1% = 5, so 30 days / 5 = 6 days to exhaust the budget if it continues. It is not yet a violation of the monthly SLO because the budget is consumed over time, but it is serious enough to act on. Confusing the burn rate with the raw percentage is the common mistake.' },
    { q: 'Why does a multiwindow burn-rate alert combine a long window (1 hour) with a short window (5 minutes)?', options: ['The long window detects significant consumption, the short window lets the alert clear soon after the problem is fixed and confirms it is still happening', 'The short window gives a more accurate error rate than the long one', 'It doubles the number of pages so nothing is missed', 'Prometheus cannot evaluate windows longer than 5 minutes alone'], answer: 0, explain: 'A long window alone keeps firing for up to an hour after recovery and cannot tell whether the problem is current. A short window alone pages on blips. Requiring both gives relevance and fast reset. Neither window is "more accurate", and the combination reduces noise rather than doubling pages.' },
    { q: 'A team sets its internal SLO equal to the SLA (99.9%) to keep things simple. What is the main risk?', options: ['The SLO will be too loose for customers', 'There is no warning zone: the first time the SLO is missed the penalty has already been incurred', 'Error budgets cannot be computed when SLO equals SLA', 'The SLA will be considered void'], answer: 1, explain: 'The SLO should sit comfortably tighter than the SLA so the team is alerted and acts before contractual penalties apply. Equal values make every miss a breach. Budgets can still be computed, and an SLA does not become void, it just becomes expensive.' },
    { q: 'Which latency SLI is best for an API where a few slow requests badly affect users?', options: ['Mean response time under 200 ms', 'The average of per-host p99 latencies under 500 ms', 'Proportion of requests completing in under 500 ms, computed from aggregated histogram buckets, at least 99%', 'Maximum latency in any 5-minute window'], answer: 2, explain: 'A proportion of good events fits error budgets and exposes the tail. Means hide tails, averaging per-host percentiles is statistically meaningless, and the maximum is dominated by single outliers, so it is unstable and not a useful target.' },
    { q: 'The error budget for the quarter is exhausted two weeks early after a series of incidents. The product manager wants to launch a major feature next week. What does a good error-budget policy say?', options: ['Launch anyway; budgets are advisory', 'Delay non-critical launches, prioritise reliability fixes until the service is back within SLO, and revisit the SLO only through a deliberate review', 'Raise the SLO target to be stricter so incidents stop', 'Remove the incidents from the calculation since they were one-offs'], answer: 1, explain: 'The point of the policy is a pre-agreed consequence: freeze risky changes and invest in reliability. Ignoring it makes the SLO meaningless; tightening it ahead of fixing the causes does not help; deleting incidents hides real user pain. Changing the SLO is legitimate only through an explicit review, not as an escape hatch.' }
  ],
  flashcards: [
    { front: 'SLI', back: 'Service level indicator: a measurement of service quality, usually a ratio of good events to valid events, for example requests under 300 ms / all valid requests.' },
    { front: 'SLO', back: 'Service level objective: the target for an SLI over a window, for example 99.9% over a rolling 30 days. Internal and stricter than any SLA.' },
    { front: 'SLA', back: 'Service level agreement: a contract that defines targets and consequences (credits, refunds) when missed. Looser than the SLO so the team has an early warning zone.' },
    { front: 'Error budget', back: '1 - SLO. At 99.9% over 30 days: 0.1%, or 43.2 minutes of total outage, or 30,000 failed requests per 30 million. Spent on releases and incidents.' },
    { front: 'Burn rate', back: 'Observed error rate divided by the allowed error rate (1 - SLO). Burn rate 1 uses exactly the whole budget by the end of the window; 14.4 uses 2% of a 30-day budget in one hour.' },
    { front: 'Multiwindow burn-rate alert', back: 'Alert only if the burn rate exceeds a threshold over both a long window (significance) and a short one (still happening, quick reset). Typical tiers: 14.4x (1h/5m, page), 6x (6h/30m, page), 1x (3d/6h, ticket).' },
    { front: 'Error-budget policy', back: 'Pre-agreed actions by budget state, such as freezing risky releases and prioritising reliability when the budget is exhausted. It gives the SLO force.' },
    { front: 'Why not average latency?', back: 'Means hide the tail. Use the proportion of requests under a threshold, computed from histograms, and never average percentiles across hosts.' },
    { front: 'Where should an SLI be measured?', back: 'As close to the user as practical: load balancer, gateway, client telemetry or synthetic probes. Server-internal metrics miss failures that never reach the process.' },
    { front: 'Rolling vs calendar SLO window', back: 'Rolling (28 or 30 days) is smoother and better for operations; calendar windows align with billing but cause end-of-period gaming.' }
  ],
  resources: [
    { title: 'Site Reliability Engineering: Service Level Objectives', url: 'https://sre.google/sre-book/service-level-objectives/', type: 'book', author: 'Google SRE team', why: 'The canonical chapter defining SLIs, SLOs, SLAs and how to pick them.', free: true },
    { title: 'The SRE Workbook: Alerting on SLOs', url: 'https://sre.google/workbook/alerting-on-slos/', type: 'book', author: 'Google SRE team', why: 'Derives burn-rate and multiwindow alerts step by step with worked numbers.', free: true },
    { title: 'The SRE Workbook: Implementing SLOs', url: 'https://sre.google/workbook/implementing-slos/', type: 'book', author: 'Google SRE team', why: 'Practical process for choosing SLIs, setting targets and writing an error-budget policy.', free: true },
    { title: 'Site Reliability Engineering: Embracing Risk', url: 'https://sre.google/sre-book/embracing-risk/', type: 'book', author: 'Marc Alvidrez', why: 'The reasoning behind error budgets and why 100 percent is not the goal.', free: true },
    { title: 'Prometheus instrumentation best practices', url: 'https://prometheus.io/docs/practices/instrumentation/', type: 'docs', author: 'Prometheus authors', why: 'How to record the request counters and histograms that SLIs are computed from.', free: true }
  ]
});
