SDH.addTopic({
  id: 'deployment-strategies',
  track: 'reliability',
  kind: 'concept',
  title: 'Deployment Strategies: Blue-Green, Canary, Rolling',
  subtitle: 'Ship new code without taking the site down, and make "undo" a button instead of a prayer.',
  level: 2,
  minutes: 35,
  importance: 2,
  tags: ['deployment', 'canary', 'blue-green', 'rolling-update', 'feature-flags', 'migrations', 'rollback'],
  prereqs: ['availability-nines', 'load-balancing'],
  related: ['observability', 'slo-sla-sli', 'failure-modes-spof', 'chaos-engineering', 'sql-vs-nosql', 'api-gateway', 'auto-scaling', 'disaster-recovery', 'microservice-patterns'],
  summary: 'A deployment strategy decides how new code replaces old code in production: all at once, one slice at a time, side by side with a switch, or to a small audience first. The strategy you pick sets your downtime, your blast radius when the release is bad, your infrastructure cost, and how fast you can undo it. Database schema changes and feature flags are the other half of safe releases.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: changing the engine while the plane flies',
      blocks: [
        { t: 'p', text: "Imagine a restaurant that must change its kitchen's menu system. The naive way is to close at 5 pm, swap everything, and reopen at 9 pm. Customers are angry, and if the new system is broken you only find out when the first hungry guest arrives. A smarter owner changes one station at a time while the others keep cooking. An even smarter owner builds an identical second kitchen, tests it with staff meals, and then flips the dining-room door from the old kitchen to the new one. The smartest owner lets the new kitchen serve just two tables first and watches whether the plates come back." },
        { t: 'p', text: "Those are, in order: **recreate**, **rolling**, **blue-green** and **canary**. Software releases are the same problem. The new version might have a bug that no test caught, or a performance regression that only shows up with real traffic, or a dependency that behaves differently in production. A **deployment strategy** is the plan for how version N+1 replaces version N so that when (not if) a release is bad, the damage is small and the recovery is fast." },
        { t: 'h', text: 'What goes wrong without a strategy' },
        { t: 'list', ordered: false, items: [
          "**Downtime on every release.** Stop the old process, start the new one, and every request in between fails. At ten releases a day this alone breaks a 99.9% target ([[availability-nines]]: 43 minutes of budget a month).",
          "**Big-bang blast radius.** A bad build reaches 100% of users in one step. You learn it is bad from a flood of alerts, not from a quiet dashboard on 1% of traffic.",
          "**Slow, scary rollback.** If undoing means rebuilding the old version, restoring a database and re-running a pipeline, an outage that should last 2 minutes lasts 45. Teams respond by deploying rarely, which makes each release bigger and riskier.",
          "**Version skew surprises.** During any gradual release, old and new code run side by side, talking to the same database and the same neighbors. Nobody planned for that, and it breaks in strange ways."
        ] },
        { t: 'callout', kind: 'note', title: 'Deploy is not release', text: "The most useful mental split in this topic: **deploying** puts code on servers; **releasing** exposes behavior to users. Strategies like rolling and canary control the first. Feature flags (covered below) control the second. Teams that separate the two can deploy ten times a day and release when the business is ready." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'How the four core strategies work',
      blocks: [
        { t: 'p', text: "Our running example: a stateless service `orders-api` running 10 instances behind a [[load-balancing]] tier, at 2,000 requests per second, currently on version v1. We are releasing v2. Capacity per instance is about 400 rps, so 10 instances give 4,000 rps of capacity at 50% utilization." },
        { t: 'h', text: '1. Recreate: stop everything, start the new thing' },
        { t: 'p', text: "Terminate all v1 instances, then start v2. It is trivially simple and guarantees that only one version exists at a time, so there is no version skew at all. The price is **downtime** equal to shutdown plus startup plus warm-up, say 60 to 120 seconds. Kubernetes exposes this as `strategy.type: Recreate` on a Deployment. It is the right choice for batch workers, internal tools with a maintenance window, and apps that cannot run two versions at once (for example one that holds an exclusive lock on a resource). It is the wrong choice for any user-facing request path." },
        { t: 'h', text: '2. Rolling: replace instances in small batches' },
        { t: 'p', text: "Replace instances a few at a time. Take the new instance through its **readiness check** before it receives traffic, drain connections from an old instance, then remove it. Kubernetes' default for a Deployment is `RollingUpdate`, controlled by two knobs: `maxSurge` (how many extra pods above the desired count may exist during the update) and `maxUnavailable` (how many pods below the desired count are allowed). Both default to 25%, which for our 10 pods means up to 3 surge and up to 2 unavailable (it rounds surge up and unavailable down)." },
        { t: 'steps', title: 'A rolling update of 10 instances with maxSurge=2, maxUnavailable=0', items: [
          { title: 'Surge', text: 'Start 2 new v2 pods (now 12 pods: 10 v1, 2 v2). Capacity never drops because maxUnavailable is 0.' },
          { title: 'Wait for ready', text: 'The v2 pods must pass their readiness probe (for example GET /healthz returns 200 after caches are warm). Until then they receive no traffic.' },
          { title: 'Retire', text: 'Once v2 pods are ready, the controller removes 2 v1 pods. Each v1 pod receives SIGTERM, is removed from the load balancer endpoints, finishes in-flight requests during its grace period (30 seconds by default in Kubernetes), then exits.' },
          { title: 'Repeat', text: 'Repeat in batches of 2 until all 10 pods are v2. Total duration is 5 batches times about 30 to 60 seconds, so 3 to 5 minutes.' },
          { title: 'Halt on trouble', text: 'If new pods never become ready (crash loop, failing probe), the rollout stalls with old pods still serving. That is the built-in safety net, and why a good readiness probe is non-negotiable.' }
        ] },
        { t: 'p', text: "Rolling updates are cheap (no extra environment, at most a few extra pods) and are the default almost everywhere: Kubernetes, ECS, and autoscaling-group instance refresh all work this way. The weakness: **during the rollout both versions serve real users** and there is no single moment where traffic flips back. Rollback is another rolling update in the opposite direction (`kubectl rollout undo deployment/orders-api`), which takes minutes, during which a bad v2 still serves a decreasing share of traffic." },
        { t: 'h', text: '3. Blue-green: two full environments and a switch' },
        { t: 'p', text: "Keep two identical production environments. **Blue** serves live traffic running v1. You deploy v2 into **green** while it receives no user traffic, run smoke tests and warm it up against real dependencies, then **switch the router** (load balancer target group, DNS weight, ingress selector, service selector) from blue to green. Blue stays up, idle, as the rollback target. If green misbehaves, flip the switch back: seconds, not minutes." },
        { t: 'diagram', dir: 'LR', caption: 'Blue-green: both environments exist; one pointer decides which gets user traffic. Rollback is moving the pointer back.', nodes: [
          { id: 'u', label: 'Users', kind: 'user' },
          { id: 'r', label: 'Router / load balancer', kind: 'lb', sub: 'the switch' },
          { id: 'b', label: 'Blue: v1 (live)', kind: 'service', sub: '10 instances' },
          { id: 'g', label: 'Green: v2 (idle, tested)', kind: 'service', sub: '10 instances' },
          { id: 'db', label: 'Shared database', kind: 'db' }
        ], edges: [
          { from: 'u', to: 'r' },
          { from: 'r', to: 'b', label: '100% before switch' },
          { from: 'r', to: 'g', label: '100% after switch', dashed: true },
          { from: 'b', to: 'db' },
          { from: 'g', to: 'db' }
        ] },
        { t: 'p', text: "Costs: you pay for roughly **double capacity** while both exist (many teams only keep green for the length of the release, then tear it down or recycle it as the next blue). The switch is all-or-nothing: 100% of users move at once, so a bug that appears only under load hits everyone, though you can undo it fast. The deepest catch is the **shared database**: blue and green almost always point at the same data store, so schema changes must work for both versions. That is the expand/contract section below. Cloud features that implement this: AWS CodeDeploy blue/green for ECS and EC2, Elastic Beanstalk environment swap, Kubernetes with two Deployments and a Service selector switch, Argo Rollouts' `blueGreen` strategy." },
        { t: 'h', text: '4. Canary: expose a small slice first and measure' },
        { t: 'p', text: "The name comes from the canary in the coal mine. Route a small fraction of real traffic to v2, compare its health against v1 (the **baseline**), and only widen the exposure if the numbers hold. If they do not, send everything back to v1 and the damage was limited to a few percent of requests." },
        { t: 'table', head: ['Stage', 'v2 traffic', 'Hold time', 'Promote if (vs v1 baseline)', 'Roll back if'], rows: [
          ['0 smoke', '0% (internal users or synthetic only)', '5 min', 'Health checks green, no crash loops', 'Any crash or failing probe'],
          ['1 canary', '1% (about 20 rps)', '10 min', 'Error rate within +0.2 percentage points; p99 latency within +10%', 'Error rate above +0.5 pp for 3 consecutive minutes, or p99 above 1.3x baseline'],
          ['2 early', '5% (100 rps)', '15 min', 'Same thresholds; no new error signatures in logs', 'Same triggers; or any 5xx spike on one dependency'],
          ['3 half', '25% then 50%', '15 min each', 'Same thresholds; saturation (CPU, memory, DB connections) in line with baseline', 'Resource growth beyond projection (for example 2x CPU per request)'],
          ['4 full', '100%', 'Bake 60 min, keep v1 image ready', 'SLO burn rate normal ([[slo-sla-sli]])', 'Burn rate above 2x for 10 min']
        ], caption: 'A realistic canary plan. The numbers are illustrative; the shape (small, measure, widen, automatic rollback) is the point.' },
        { t: 'p', text: "Why 1% at first? Because it caps the harm and still gives you data. At 2,000 rps total, 1% is 20 rps, which is 12,000 requests in 10 minutes. If v2 has a true 2% error rate against a 0.1% baseline, you would see about 240 errors against 12 expected, which is unmistakable. If v2 is only 0.03 percentage points worse (about 16 errors against 12), 12,000 requests cannot separate it from noise, so you need either more traffic share or a longer hold. This is why small services canary at a larger percentage and why canary *analysis* (statistics, not eyeballing) matters." },
        { t: 'viz', id: 'deployment-strategies-viz', caption: 'Switch between recreate, rolling, blue-green and canary. Inject a bad release and compare how many users are affected and how long recovery takes.' },
        { t: 'h', text: 'How traffic is split in a canary' },
        { t: 'list', ordered: false, items: [
          "**By instance count.** 1 of 100 pods runs v2 and the load balancer spreads evenly, so v2 gets about 1%. Crude: the split is tied to pod counts, so 1% needs 100 pods.",
          "**By weighted routing.** The load balancer, ingress, service mesh ([[service-mesh]]) or API gateway ([[api-gateway]]) sends N% of requests to the canary regardless of pod counts. Argo Rollouts with an ingress or mesh integration, Istio traffic weights, AWS ALB weighted target groups and Envoy weighted clusters all do this.",
          "**By cohort.** Route by user id hash, tenant, region or an internal-employee header. A user then sees one consistent version, which avoids a flapping UI; staff and one small region make great first cohorts. Hash the user id so the same user always lands on the same side."
        ] }
      ]
    },
    {
      id: 'variants',
      title: 'Other tools: shadow traffic, feature flags, and automation',
      blocks: [
        { t: 'h', text: 'Shadow (mirror) deployments' },
        { t: 'p', text: "Copy production requests to v2 and discard v2's responses; users only ever see v1's answers. This lets you test performance and correctness on real traffic with zero user risk. It is excellent for rewrites (a new search ranker, a new pricing engine) where you want to diff v1 and v2 outputs. The traps: v2 must not cause **side effects** (no double charges, no duplicate emails, writes to a scratch database only), mirrored traffic doubles load on shared dependencies, and requests with personal data raise privacy questions. Envoy, Istio and NGINX can mirror requests; GitHub's Scientist library popularised the experiment-and-compare pattern for code paths." },
        { t: 'h', text: 'Feature flags: decouple release from deploy' },
        { t: 'p', text: "A **feature flag** (or toggle) is a runtime condition around new behavior: `if (flags.enabled('new-checkout', user)) { ... } else { ... }`. The new code is deployed dark (present in the binary but off). Release becomes a configuration change that does not need a deploy: turn on for employees, then 1% of users, then a region, then everyone. Turning it off is instant, with no redeploy, which makes the flag the **fastest rollback** you own: a kill switch." },
        { t: 'table', head: ['Flag type', 'Lifetime', 'Example', 'Who flips it'], rows: [
          ['Release flag', 'Days to weeks, then delete', 'Ship the new checkout dark; ramp 1%, 10%, 100%', 'Engineering'],
          ['Experiment flag', 'Weeks', 'A/B test of two ranking models, with metrics', 'Product and data'],
          ['Ops / kill switch', 'Long-lived', 'Disable recommendations if its backend is on fire', 'On-call engineer'],
          ['Permission flag', 'Long-lived', 'Premium features, enterprise-only', 'Product, via entitlements (better handled in [[authn-authz]])']
        ], caption: 'Martin Fowler\'s taxonomy of toggles in short form. Different lifetimes demand different hygiene.' },
        { t: 'p', text: "Real tools: LaunchDarkly, Unleash, Flagsmith, Split, Statsig, and the vendor-neutral OpenFeature API that lets you swap providers. Costs: every flag doubles the code paths you must reason about; stale flags rot into permanent complexity and have caused famous incidents (an old flag re-enabled dormant code at one trading firm in 2012, with disastrous results). Treat release flags as debt with an expiry date and delete them once the rollout finishes. Evaluate flags from a local in-memory cache fed by a streaming connection, so the flag service going down degrades to the last known values, not an outage ([[circuit-breaker-bulkhead]])." },
        { t: 'h', text: 'Progressive delivery and automation' },
        { t: 'p', text: "Doing canary by hand (edit weight, wait, look at dashboards) does not scale to dozens of services. **Progressive delivery** tools encode the plan and the judgment. **Argo Rollouts** replaces the Kubernetes Deployment with a Rollout resource whose `strategy.canary.steps` list is something like `setWeight: 5`, `pause: {duration: 10m}`, `setWeight: 25`, `analysis`, and so on; an AnalysisTemplate queries Prometheus (or Datadog, and others) and aborts the rollout, returning to the stable ReplicaSet automatically, if a metric fails. **Flagger** does the same with Istio, Linkerd, NGINX or others. **Spinnaker** (open-sourced by Netflix) orchestrates pipelines across clouds and, with **Kayenta** (a Netflix and Google collaboration), performs automated canary analysis by statistically comparing canary and baseline metrics and producing a score. AWS CodeDeploy and Google Cloud Deploy offer managed equivalents." },
        { t: 'sequence', caption: 'Automated canary with metric-gated promotion and automatic rollback.', actors: [{ id: 'ci', label: 'CI/CD' }, { id: 'rc', label: 'Rollout controller' }, { id: 'lb', label: 'Router' }, { id: 'm', label: 'Metrics (Prometheus)' }], steps: [
          { from: 'ci', to: 'rc', text: 'Image orders-api:v2 pushed, start rollout' },
          { from: 'rc', to: 'lb', text: 'setWeight 1%', note: 'v2 pods created and ready first' },
          { from: 'rc', to: 'm', text: 'Query error rate and p99 for v2 vs v1 (10 min)' },
          { from: 'm', to: 'rc', text: 'v2 error 0.12% vs v1 0.10%: pass', dashed: true },
          { from: 'rc', to: 'lb', text: 'setWeight 5%, then 25%' },
          { from: 'rc', to: 'm', text: 'Query again after 15 min' },
          { from: 'm', to: 'rc', text: 'v2 error 1.9% vs v1 0.1%: FAIL', dashed: true, note: 'threshold +0.5 pp breached' },
          { from: 'rc', to: 'lb', text: 'setWeight 0%, scale v2 to zero (abort)' },
          { from: 'rc', to: 'ci', text: 'Rollout aborted; page owner with the failing metric', dashed: true }
        ] }
      ]
    },
    {
      id: 'migrations',
      title: 'Databases: expand and contract, and why schema is the hard part',
      blocks: [
        { t: 'p', text: "Code is easy to roll back because it is stateless: put v1 back and it works. **Data is not.** A migration that drops a column cannot be undone by redeploying the old binary, because the data is gone. And every strategy above except recreate runs old and new code simultaneously against one database. So the rule for safe releases is: **every schema state must be compatible with both the old and the new code**, and a deploy must never be coupled to a destructive change." },
        { t: 'h', text: 'The expand and contract pattern (parallel change)' },
        { t: 'p', text: "Worked example: rename the column `users.fullname` to `users.display_name` while serving traffic. A one-line `ALTER TABLE ... RENAME COLUMN` would instantly break every v1 instance still running. Instead, split it into releases that are each individually safe and reversible:" },
        { t: 'table', head: ['Release', 'Schema change', 'Code behavior', 'Safe to roll back to previous release?'], rows: [
          ['R1 expand', 'Add nullable column `display_name`. No data movement yet.', 'v1 code ignores it. Still reads and writes `fullname`.', 'Yes. Old code never needs the new column.'],
          ['R2 dual write', 'Once every instance dual-writes, backfill: copy `fullname` into `display_name` for existing rows in batches of, say, 10,000 rows with pauses, never one huge transaction.', 'New code writes both columns, reads `fullname`.', 'Yes. Old code still works, but it writes only `fullname`, so rerun the backfill after redeploying.'],
          ['R3 switch reads', 'None. Verify with a check job that the columns match on 100% of rows.', 'Code reads `display_name`, still writes both.', 'Yes. `fullname` is still up to date.'],
          ['R4 stop old writes', 'None.', 'Code writes only `display_name`.', 'Yes back to R3 (it reads `display_name`). Going further back is lossy: `fullname` goes stale. Do this only after confidence.'],
          ['R5 contract', 'Drop `fullname` (days or weeks later).', 'No code references the old column.', 'No. This is the point of no return, so make it a separate, deliberate, delayed step.']
        ], caption: 'Five small releases instead of one risky one. The only irreversible step is last and is separated from any code deploy.' },
        { t: 'callout', kind: 'warn', title: 'Dangerous migrations to know by name', text: "Adding a NOT NULL column with a default on a big table can lock it for a long time in older database versions. Adding an index without the concurrent option blocks writes (in PostgreSQL use `CREATE INDEX CONCURRENTLY`). Changing a column type usually rewrites the whole table. Renaming or dropping anything is a break for old code. For very large tables use an online schema change tool: gh-ost or pt-online-schema-change for MySQL, which build a shadow copy and swap it in." },
        { t: 'h', text: 'Compatibility is a contract in more places than the database' },
        { t: 'list', ordered: false, items: [
          "**APIs between services.** Follow the tolerant-reader and additive-change rule: add optional fields, never remove or repurpose a field in one step. Deploy the consumer that can *read* the new field before the producer that *sends* it. See [[api-design-best-practices]].",
          "**Message schemas.** A consumer on v1 will read messages written by a producer on v2 (and the reverse after rollback). Use schema evolution with defaults (Avro, Protobuf field numbers are never reused) and registry compatibility checks ([[kafka-deep-dive]]).",
          "**Caches.** If v2 writes a different serialization to Redis, v1 will choke on it, and a rollback will leave poisoned entries. Version your cache keys (`user:v2:123`) ([[cache-pitfalls]]).",
          "**Sessions and tokens.** If v2 changes the cookie or token format, rolling back logs everyone out unless v1 can still parse it."
        ] },
        { t: 'callout', kind: 'sde2', title: 'The sentence that signals seniority', text: "\"Deploys must be backward compatible with the previous version, because during a rolling or canary release both versions run at once, and because rollback has to be safe. So we ship schema changes ahead of the code that needs them and drop old columns only after nothing reads them.\"" }
      ]
    },
    {
      id: 'variants-compare',
      title: 'Choosing a strategy',
      blocks: [
        { t: 'compare', title: 'Rolling vs blue-green vs canary', items: [
          { name: 'Rolling update', pros: ['Cheapest: little or no extra capacity.', 'Built into Kubernetes, ECS and autoscaling groups, zero extra tooling.', 'No downtime if probes are right.'], cons: ['Both versions live for minutes; skew is unavoidable.', 'Rollback is slow because it is another rollout.', 'No automatic judgment about whether v2 is healthy beyond readiness.'], useWhen: 'Stateless services with backward-compatible changes and good probes. The sensible default.' },
          { name: 'Blue-green', pros: ['Instant, simple rollback by flipping the pointer.', 'Full production-like testing of green before any user sees it.', 'No version skew *between users* at a point in time (a user is on one side).'], cons: ['Double infrastructure during the release.', 'All-or-nothing exposure: a load-only bug hits 100% before you can react.', 'Shared database still forces compatible schemas; warm-up of cold caches on green can cause a latency spike at the switch.'], useWhen: 'Releases where fast rollback matters more than gradual exposure, regulated change windows, and stateful-ish apps that dislike mixed versions.' },
          { name: 'Canary', pros: ['Smallest blast radius: a bad build hurts 1% for minutes.', 'Real-traffic evidence before widening.', 'Can be automated and metric-gated.'], cons: ['Needs strong observability ([[observability]]) and traffic-splitting capability.', 'Slowest to reach 100%; two versions live for a long time.', 'Low-traffic services cannot generate statistically meaningful signal at 1%.', 'Users in the canary cohort take the pain.'], useWhen: 'High-traffic, user-facing services where a bad release is expensive, and you have good SLIs.' }
        ] },
        { t: 'table', head: ['Strategy', 'Downtime', 'Extra cost', 'Blast radius if bad', 'Rollback speed', 'Version skew'], rows: [
          ['Recreate', 'Yes (1 to 2 min)', 'None', '100% of users, plus downtime', 'Slow (redeploy)', 'None'],
          ['Rolling', 'No', 'Low (surge pods)', 'Grows from 0% to 100% over minutes', 'Minutes (reverse rollout)', 'Yes, minutes'],
          ['Blue-green', 'No', 'High (2x during release)', '100% after the switch', 'Seconds (flip back)', 'Minimal'],
          ['Canary', 'No', 'Low to medium', '1% to 5% typically', 'Seconds if automated (weight to 0)', 'Yes, long'],
          ['Shadow', 'No', 'Medium (duplicate traffic)', '0% (responses discarded)', 'N/A (not serving)', 'N/A']
        ], caption: 'Combine them in practice: blue-green for the platform, canary for the app, feature flags for the behavior.' }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and rollback realities',
      blocks: [
        { t: 'p', text: "Every strategy trades money, time and complexity for safety. A canary pipeline with automated analysis takes real engineering: metrics must be per-version (tag every metric with the version label, otherwise you cannot compare), alert thresholds must be tuned, and flapping metrics cause false rollbacks. A team with three services and no observability should not build it; a rolling update plus good probes plus a feature flag on the risky thing is a far better return." },
        { t: 'h', text: 'Rollback is not always possible' },
        { t: 'list', ordered: false, items: [
          "**Rolling back code is easy; rolling back data is not.** If v2 wrote data in a new format that v1 cannot read, rolling back breaks reads. Prefer **roll forward** (ship a fix) when the data has already moved on, and design v1 to tolerate v2's data.",
          "**Irreversible side effects.** Emails sent, payments captured, messages published, third-party webhooks fired. A rollback does not unsend them. Gate dangerous new behavior behind a flag so you can stop the bleeding without a deploy ([[saga-pattern]] covers compensation).",
          "**Rollback is itself a deploy.** It can fail too: the old image was garbage-collected from the registry, the old config no longer matches the new database, the old version's dependencies changed. Keep the last 2 to 3 images, rehearse rollbacks, and keep **configuration** versioned with the code.",
          "**Who decides?** The best rollbacks are automatic. Second best: a runbook that tells the on-call engineer to roll back first and diagnose later. A rollback should never need a meeting."
        ] },
        { t: 'h', text: 'Operational requirements that make any strategy work' },
        { t: 'list', ordered: false, items: [
          "**Readiness and liveness probes that mean something.** A readiness probe that returns 200 before the app can reach its database lets traffic hit a broken instance. Distinguish *ready for traffic* from *alive*.",
          "**Graceful shutdown.** On SIGTERM stop accepting new connections, finish in-flight requests, then exit. Without it, every rolling update drops a few requests. In Kubernetes a `preStop` sleep of a few seconds helps endpoint removal propagate before the process stops.",
          "**Connection draining at the load balancer.** Same idea at the LB layer: deregistration delay.",
          "**Autoscaling interactions.** A deploy that restarts pods can look like a traffic drop or spike to an autoscaler ([[auto-scaling]]). Pause scaling decisions or use stabilization windows during rollouts.",
          "**Cold starts and caches.** New instances start with empty caches and unoptimized JIT. Warm up before switching, or ramp traffic slowly: this is another reason canary beats instant switches."
        ] },
        { t: 'callout', kind: 'tip', title: 'A good default pipeline', text: "Build once, promote the same artifact through staging to production (never rebuild per environment). Deploy to production as a rolling or canary release with automated metric gates and automatic rollback. Put risky behavior behind a flag. Make schema changes backward compatible and separate from code releases. Deploy small and often: a 20-line diff is easy to reason about and to revert." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Kubernetes Deployments** implement recreate and rolling updates natively and keep a revision history so `kubectl rollout undo` can revert to the previous ReplicaSet. Blue-green and real canary weights come from adding a mesh, ingress controller, or Argo Rollouts / Flagger.",
          "**Netflix** built Spinnaker for multi-cloud delivery and uses red/black deployments (their name for blue-green, in which the old group is disabled but kept for fast rollback) and automated canary analysis through Kayenta. Their engineering blog describes this publicly.",
          "**AWS** CodeDeploy offers in-place (rolling) and blue/green deployments, with canary and linear traffic-shifting configurations for Lambda and ECS, and CloudWatch alarms that trigger automatic rollback.",
          "**Facebook and other large web companies** have described gradual internal rollouts: employees first, then a small percentage of production, then clusters and regions, with continuous monitoring gating each step. Feature gating systems are how they ship features dark.",
          "**Google** SRE practice describes canarying as a core release technique: push to a small portion of servers, look at it, then continue ([[slo-sla-sli]] define what 'look' means).",
          "**Database changes** at scale use online schema change tools: GitHub's gh-ost, Percona's pt-online-schema-change, PostgreSQL's concurrent index builds, and Vitess's online DDL for sharded MySQL."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Deployment strategy rarely gets a whole question, but it appears as a follow-up in almost every design: 'How do you release this safely?' or 'What if a bad deploy takes it down?' Raise it yourself at the end of a design when you discuss operations: it shows you think beyond the happy path. Case studies where it matters most: [[cs-payment-system]] (money, so slow exposure and flags), [[cs-flash-sale]] (freeze deploys during the event), [[cs-notification-system]] (side effects cannot be undone)." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"I would roll out with a canary: deploy v2 to a small slice, maybe 1% of traffic, and compare error rate and p99 against the v1 baseline for ten minutes. If it holds, widen to 5, 25, 50, 100 percent, with automatic rollback if a metric breaches a threshold. New behavior goes behind a feature flag so I can turn it off without a deploy. Schema changes use expand and contract so both versions work against the same database, and the destructive step ships last, separately. Rollback is just setting the canary weight to zero.\"" },
        { t: 'h', text: 'Follow-ups to be ready for' },
        { t: 'list', ordered: false, items: [
          "**Blue-green or canary?** Blue-green for instant rollback and cheap simplicity when you can afford double capacity; canary when blast radius matters and you have the metrics. Say they combine: blue-green infrastructure with a weighted switch is a canary.",
          "**How do you do a database migration with zero downtime?** Expand, dual-write, backfill in batches, switch reads, stop old writes, contract later. Name the one-way door.",
          "**What if the canary traffic is too low to detect problems?** Longer hold times, a larger initial slice, synthetic load, or detecting via error budgets rather than rates.",
          "**How do you handle stateful services or long-lived connections (WebSockets)?** Drain gently, let clients reconnect with jitter ([[retries-backoff-jitter]]), and deploy one shard or zone at a time ([[realtime-comms]]).",
          "**What about rollback when v2 already wrote data?** Prefer roll forward; keep v1 tolerant of v2 data; use flags to disable the feature even if you cannot revert the schema."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Dropping or renaming a column in the same release as the code change.** The classic outage: the migration runs first and every v1 instance starts throwing errors. Always expand first, contract much later.",
          "**A readiness probe that only checks the process is up.** Traffic reaches an instance that cannot talk to its database. Probe the real dependencies cheaply, but avoid probes that fail when a *shared* dependency blips or every instance leaves rotation at once.",
          "**Metrics not tagged by version.** If dashboards aggregate v1 and v2, a bad canary hides in the average. Tag metrics, logs and traces with the release version.",
          "**Auto-rollback with no hysteresis.** A single noisy minute triggers a rollback, then a redeploy, then another, and the pipeline flaps. Require sustained breaches and compare against a baseline from the same time window, not an absolute number.",
          "**Never testing the rollback.** Teams practice deploys daily but have never executed an undo. Rehearse it on staging and occasionally in production.",
          "**Flags that never die.** Dozens of stale flags make behavior impossible to predict. Put an owner and a removal date on every release flag.",
          "**Deploying on Friday afternoon without a plan to watch it.** Automation does not replace being around to respond. Freeze windows around peak events, but note that frequent small releases are safer than infrequent big ones.",
          "**Assuming blue-green means no skew.** Users still bounce between versions if sessions or caches are not consistent, and both environments still share the database."
        ] }
      ]
    }
  ],
  takeaways: [
    'Deploy (put code on servers) and release (expose behavior to users) are different steps; feature flags let you separate them and give you the fastest rollback.',
    'Recreate has downtime, rolling is the cheap default but mixes versions for minutes, blue-green gives instant rollback at double cost, canary gives the smallest blast radius but needs real metrics.',
    'A canary is a plan, not a vibe: small slice, per-version metrics, explicit promote and rollback thresholds, and automatic abort.',
    'Old and new code run against the same database, so every schema state must work for both. Use expand and contract: add, dual-write, backfill, switch reads, stop old writes, and drop last as a separate delayed step.',
    'Code rollback is easy, data and side effects are not. Prefer roll-forward when data has moved on, and keep the previous version tolerant of the new data.',
    'Readiness probes, graceful shutdown and connection draining are what make rolling updates actually zero-downtime.',
    'Tag every metric, log and trace with the release version, otherwise you cannot compare canary against baseline.',
    'In interviews, mention release safety proactively: canary, flag, backward-compatible schema, and a one-step rollback.'
  ],
  interviewQuestions: [
    { q: 'You deploy a new version of a service handling 5,000 rps. How do you release it safely?', level: 'SDE-2', hint: 'Start small, measure against a baseline, make undo cheap.', answer: ['Canary: send 1% of traffic to v2 (about 50 rps), compare error rate, p99 and saturation against v1 for 10 to 15 minutes.', 'Widen in steps (5, 25, 50, 100%) with metric gates, and automatic rollback by setting the weight to 0 if a threshold is breached for several minutes.', 'New behavior behind a feature flag as an additional kill switch; artifact built once and promoted.', 'Backward-compatible schema and API changes, because both versions run at once.', 'Mention tooling: Argo Rollouts, Flagger or Spinnaker with Kayenta, metrics tagged by version.'] },
    { q: 'Explain how you would rename a database column in a live system with no downtime.', level: 'SDE-2', hint: 'Never in one step; think expand and contract.', answer: ['Expand: add the new nullable column; old code ignores it.', 'Deploy code that writes to both columns, then, once every instance does so, backfill existing rows in small batches.', 'Verify equality, switch reads to the new column, then stop writing the old one.', 'Contract: drop the old column days later in a separate change; this is the only irreversible step.', 'Each intermediate release is safe to roll back, because the schema works for both code versions.'] },
    { q: 'Compare blue-green and canary. When would you choose each?', level: 'SDE-2', hint: 'Exposure vs rollback speed vs cost.', answer: ['Blue-green: full parallel environment, atomic switch, rollback in seconds, 2x cost during release, 100% exposure at the switch.', 'Canary: gradual exposure, smallest blast radius, requires observability and traffic splitting, slower to complete.', 'Choose blue-green for simple fast rollback and when you can afford the capacity; canary for high-traffic services where a bad release is expensive.', 'They compose: a blue-green environment with weighted routing is effectively a canary.', 'Both leave the database shared, so schema compatibility is needed in both.'] },
    { q: 'A canary shows error rate 0.4% vs baseline 0.1% at 1% traffic. What do you do?', level: 'SDE-2', hint: 'Is it signal or noise, and what is the cost of being wrong?', answer: ['Check sample size: at 20 rps for 10 minutes that is 12,000 requests, so a 0.3 pp difference is about 36 extra errors; likely real but verify statistical confidence.', 'Look at error signatures by type and endpoint, and whether errors come from v2 pods specifically (version-tagged logs and traces).', 'Hold exposure at 1% or roll back; the cost of a 1% rollback is tiny, so bias to abort and investigate.', 'If the rollback criteria are pre-agreed (for example +0.2 pp sustained for 5 minutes), follow the runbook rather than debating.', 'After fixing, redeploy with a regression test or alert for the new failure.'] },
    { q: 'Why is a rolling update with long-lived WebSocket connections tricky?', level: 'SDE-3', hint: 'Connections do not move on their own.', answer: ['Draining a pod does not move existing connections; they break when the pod terminates, and all clients reconnect at once (thundering herd).', 'Mitigate by reconnecting with jittered backoff, a long graceful termination period, and shedding connections gradually from the draining node.', 'Roll one zone or shard at a time and keep surge capacity so reconnects have somewhere to go.', 'Version-negotiate the protocol so old clients and new servers interoperate.'] }
  ],
  quiz: [
    { q: 'Your team deploys v2 with a migration that drops the column `legacy_flag`. v2 no longer reads it. You run the migration first, then a rolling update. During the rollout, what happens?', options: ['Nothing; v2 does not use the column so everything is fine', 'v1 instances still running during the rollout fail on queries that reference the dropped column', 'The rollout automatically pauses because Kubernetes detects the schema change', 'v2 pods fail their readiness check, so v1 keeps serving normally'], answer: 1, explain: 'During a rolling update v1 and v2 run together against the same database. v1 still reads the dropped column, so its queries fail. The fix is expand/contract: ship v2 first (which stops using the column), and drop it in a later, separate release once nothing reads it.' },
    { q: 'You have a service with 20 rps total and want a canary at 1%. What is the main problem?', options: ['At 0.2 rps the canary receives about 12 requests in 1 minute, too few to detect anything but catastrophic failure', 'Kubernetes cannot split traffic below 10%', 'Canary deployments only work with blue-green infrastructure', 'The canary would receive no requests at all because 1% rounds down to zero'], answer: 0, explain: 'Statistical power depends on request count. At 20 rps a 1% slice gets almost nothing in a short window. Use a larger initial slice, a long hold time, or synthetic traffic for low-volume services. Weighted routing can send 1% fine; the issue is signal, not mechanics.' },
    { q: 'Which rollback is genuinely hardest to perform safely?', options: ['Reverting a stateless service image to the previous tag', 'Flipping a blue-green switch back to blue', 'Reverting after v2 has written data in a new format that v1 cannot parse', 'Setting a feature flag to off'], answer: 2, explain: 'Code rolls back easily, flags flip instantly, and a blue-green pointer is trivial to move. State is the problem: once v2 has written incompatible data, going back breaks reads. This is why v1 must tolerate v2 data and why roll-forward is often chosen.' },
    { q: 'A rolling update with maxUnavailable=0 and maxSurge=1 on 10 pods stalls at 11 pods. New pods are Running but never Ready. What is the best interpretation?', options: ['Kubernetes is broken; delete the Deployment and recreate it', 'maxSurge must be raised to 100% to continue', 'The old pods are being killed anyway, causing a partial outage', 'The safety net is working: v2 fails its readiness probe, so old pods keep serving and the bad release never takes traffic'], answer: 3, explain: 'Rolling updates only retire old pods after new ones are Ready. A stalled rollout with healthy old pods means the release is bad but no user impact occurred. Investigate v2 (logs, config, dependency) and roll back or fix forward.' },
    { q: 'Why is blue-green not a complete answer to zero-downtime releases of a service that changes its database schema?', options: ['Blue-green cannot use a database', 'The environments are separate databases, so data diverges', 'Both environments usually share one database, so the schema must be compatible with both versions at the switch and at rollback', 'Blue-green requires downtime to copy data'], answer: 2, explain: 'Blue and green normally share the data layer. The switch is atomic for traffic but not for schema. If green needs a schema that breaks blue, rolling back to blue fails. Expand/contract keeps both sides valid.' },
    { q: 'What gives you the fastest way to stop a bad feature that is already deployed to 100% of servers?', options: ['A new rolling update with the previous image', 'A feature flag kill switch that disables the code path at runtime', 'Scaling the service to zero and back up', 'Rebuilding the artifact from the previous commit'], answer: 1, explain: 'A flag flip takes effect in seconds without a deploy or restart. Rolling back an image takes minutes, and rebuilding takes longer. This is why risky behavior should ship behind a flag even when you also canary.' }
  ],
  flashcards: [
    { front: 'Recreate vs rolling deployment', back: 'Recreate stops all old instances, then starts new ones: simple, one version at a time, but downtime. Rolling replaces instances in batches gated by readiness: no downtime, little extra cost, but both versions serve simultaneously.' },
    { front: 'Blue-green deployment', back: 'Two identical environments; deploy and test the new version in the idle one, then switch the router. Rollback is switching back. Costs double capacity and exposes 100% of traffic at the switch.' },
    { front: 'Canary release', back: 'Send a small share of real traffic (for example 1%) to the new version, compare its metrics with the baseline, widen in steps, and roll back automatically if thresholds are breached.' },
    { front: 'Shadow (mirror) traffic', back: 'Duplicate production requests to the new version and discard its responses. Tests correctness and load with zero user risk, but must avoid side effects and doubles dependency load.' },
    { front: 'Expand and contract (parallel change)', back: 'Make a breaking schema change in safe steps: add new, dual-write and backfill, switch reads, stop old writes, then drop the old structure in a separate later release.' },
    { front: 'Deploy vs release', back: 'Deploy puts code on servers; release exposes behavior to users. Feature flags separate them so you can ship dark and roll out or back with configuration.' },
    { front: 'Kubernetes maxSurge and maxUnavailable', back: 'maxSurge is how many extra pods may exist above the desired count during a rolling update; maxUnavailable is how many may be missing. Both default to 25%.' },
    { front: 'Why tag metrics with the release version?', back: 'Aggregated metrics hide a bad canary in the average. Per-version metrics let you compare canary against baseline and trigger rollback on the difference.' },
    { front: 'Roll back vs roll forward', back: 'Rolling back reverts to the previous version; rolling forward ships a fix. When v2 already changed data or caused side effects, roll forward (with v1 tolerant of v2 data) is often safer.' },
    { front: 'What makes a rolling update truly zero-downtime?', back: 'Meaningful readiness probes, graceful shutdown on SIGTERM, load balancer connection draining, and backward-compatible changes between versions.' }
  ],
  resources: [
    { title: 'Kubernetes: Deployments (rolling update, rollback)', url: 'https://kubernetes.io/docs/concepts/workloads/controllers/deployment/', type: 'docs', author: 'Kubernetes', why: 'The authoritative description of RollingUpdate, maxSurge, maxUnavailable, Recreate and rollout undo.', free: true },
    { title: 'Argo Rollouts documentation', url: 'https://argo-rollouts.readthedocs.io/en/stable/', type: 'docs', author: 'Argo Project', why: 'See concrete canary and blue-green step definitions and metric-based analysis with automatic abort.', free: true },
    { title: 'BlueGreenDeployment', url: 'https://martinfowler.com/bliki/BlueGreenDeployment.html', type: 'article', author: 'Martin Fowler', why: 'A short, clear origin of the blue-green idea including the database caveat.', free: true },
    { title: 'CanaryRelease', url: 'https://martinfowler.com/bliki/CanaryRelease.html', type: 'article', author: 'Danilo Sato', why: 'Canary releases explained with cohort selection and the relationship to blue-green.', free: true },
    { title: 'Feature Toggles (aka Feature Flags)', url: 'https://martinfowler.com/articles/feature-toggles.html', type: 'article', author: 'Pete Hodgson', why: 'The best taxonomy of toggle types, their lifetimes and the cost of toggle debt.', free: true },
    { title: 'ParallelChange (expand and contract)', url: 'https://martinfowler.com/bliki/ParallelChange.html', type: 'article', author: 'Martin Fowler', why: 'The pattern behind zero-downtime schema and API changes.', free: true },
    { title: 'Site Reliability Engineering: Release Engineering', url: 'https://sre.google/sre-book/release-engineering/', type: 'book', author: 'Google SRE', why: 'How Google thinks about hermetic builds, gradual rollouts and automation of releases.', free: true }
  ],
  viz: ['deployment-strategies-viz']
});
