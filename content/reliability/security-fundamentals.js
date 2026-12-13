SDH.addTopic({
  id: 'security-fundamentals',
  track: 'reliability',
  kind: 'concept',
  title: 'Security Fundamentals: Encryption, Secrets, DDoS, OWASP',
  subtitle: 'The handful of ideas that stop most real attacks: assume hostile input, encrypt, hash, minimise power, and log everything.',
  level: 2,
  minutes: 40,
  importance: 2,
  tags: ['security', 'owasp', 'encryption', 'secrets', 'ddos', 'waf', 'least-privilege', 'threat-modeling'],
  prereqs: ['https-tls', 'authn-authz'],
  related: ['api-gateway', 'rate-limiting-algorithms', 'cdn', 'observability', 'disaster-recovery', 'proxies', 'multi-tenancy', 'rest-api-design', 'service-mesh'],
  summary: 'System security is mostly applying a short list of well-understood defenses consistently: treat all input as hostile (injection, XSS, CSRF, SSRF), enforce access control on every object, encrypt data in transit and at rest with managed keys, hash passwords with a slow algorithm, keep secrets out of code, layer DDoS protection, give every component the least privilege it needs, and keep an audit trail.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: a castle is not a wall',
      blocks: [
        { t: 'p', text: "A medieval castle had a moat, a wall, a gate, guards at the gate, locked inner doors and a treasure room with its own lock. No single layer was perfect. A ladder beats the wall, a bribed guard opens the gate. But an attacker needed to beat *all* of them, quietly, before someone raised the alarm. Software security is the same: **defense in depth**. Each control assumes the one outside it may fail." },
        { t: 'p', text: "Beginners imagine security as a clever hacker defeating cryptography. In practice almost every breach is mundane: a SQL query built by string concatenation, an S3 bucket left public, an API endpoint that forgets to check who owns the record, a password database stored with a fast hash, an admin key committed to git, a service account with permission to do everything. The good news is that this means the defenses are knowable, finite and checkable." },
        { t: 'callout', kind: 'note', title: 'The CIA triad', text: "Security goals are **Confidentiality** (only the right people read it), **Integrity** (nobody alters it undetected) and **Availability** (it works when needed: this is where DDoS and [[disaster-recovery]] live). A control usually serves one of these; naming which one is a good habit in design discussions." },
        { t: 'h', text: 'Threat modeling, lite' },
        { t: 'p', text: "You cannot defend against everything, so first decide *what* you are defending against. A five-minute threat model for any design:" },
        { t: 'steps', title: 'Threat modeling in four questions', items: [
          { title: 'What are we building?', text: 'Draw the data flow diagram: clients, gateway, services, databases, third parties. Mark the **trust boundaries**: lines where data crosses from less trusted to more trusted (internet to gateway, service to database, your VPC to a vendor API).' },
          { title: 'What can go wrong?', text: 'At every boundary and data store walk through STRIDE: **S**poofing (fake identity), **T**ampering (modifying data), **R**epudiation (denying an action with no proof), **I**nformation disclosure, **D**enial of service, **E**levation of privilege.' },
          { title: 'What are we doing about it?', text: 'For each credible threat choose a control (authenticate, validate, encrypt, rate limit, log) or consciously accept the risk. Rank by likelihood times impact, not by how exotic it sounds.' },
          { title: 'Did we do a good job?', text: 'Review, test (including penetration tests and abuse-case tests), and repeat when the design changes. A threat model is a living document, not a one-time ritual.' }
        ] },
        { t: 'p', text: "Example: a file-sharing service. Boundary: internet to API. Spoofing: stolen session cookie, mitigated by short-lived tokens and MFA. Information disclosure: guessing a share link, mitigated by 128-bit random ids and expiring links. Elevation: a viewer edits a file, mitigated by per-object checks ([[authn-authz]]). Denial of service: uploading 50 GB files in a loop, mitigated by size limits and per-user quotas ([[rate-limiting-algorithms]])." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'The OWASP risks and their concrete fixes',
      blocks: [
        { t: 'p', text: "The **OWASP Top 10** is a regularly updated, community-ranked list of the most critical web application risks. Categories shift between editions, but the families stay the same. Here are the ones every SDE-2 must be able to explain, each with the attack and the fix." },
        { t: 'h', text: 'Broken access control' },
        { t: 'p', text: "Consistently at or near the top of the list. The server fails to enforce what an authenticated user is allowed to do: reading another user's order by changing an id (IDOR), calling an admin endpoint because the UI merely hid the button, or modifying a role field in a JSON body. **Fix:** deny by default; check authorization on the server for every request and every object; derive the user from the verified token, never from a request field; write tests that try to access another tenant's data. Details in [[authn-authz]]." },
        { t: 'h', text: 'Injection (SQL, command, NoSQL, LDAP)' },
        { t: 'p', text: "The attacker's input is interpreted as code. If you build a query with string concatenation, the data becomes part of the SQL:" },
        { t: 'code', lang: 'java', caption: 'Vulnerable vs safe. With input  x\' OR \'1\'=\'1  the first query returns every user; the second treats the input strictly as data.', code: '// VULNERABLE: input becomes part of the SQL text\nString sql = "SELECT * FROM users WHERE email = \'" + email + "\'";\nstmt.executeQuery(sql);\n\n// SAFE: parameterized query; the driver sends the query and the value separately\nPreparedStatement ps = conn.prepareStatement("SELECT * FROM users WHERE email = ?");\nps.setString(1, email);\nResultSet rs = ps.executeQuery();' },
        { t: 'p', text: "**Fix:** parameterized queries or a well-used ORM (and still no concatenation in ORM raw-query escape hatches); allowlist validation for things that cannot be parameterized (column names, sort direction); run the application's database account with minimal rights (a web app that cannot `DROP TABLE` turns a catastrophe into a bug); never shell out with user input, or use an argument array with no shell. The same principle applies to NoSQL operators, LDAP filters and template engines." },
        { t: 'h', text: 'Cross-site scripting (XSS)' },
        { t: 'p', text: "The attacker gets their JavaScript to run in another user's browser, inside your origin, so it can read the page, make authenticated requests as the user and steal tokens kept in storage. **Stored XSS**: a comment containing `<script>` is saved and shown to everyone. **Reflected**: a malicious link whose parameter is echoed into the page. **DOM-based**: client-side code writes untrusted data into the DOM unsafely (`innerHTML`)." },
        { t: 'list', ordered: false, items: [
          "**Encode output for the context** (HTML body, attribute, JavaScript, URL). Modern frameworks (React, Angular, Vue) escape by default; the danger is the escape hatches such as `dangerouslySetInnerHTML` and `v-html`.",
          "**Sanitise rich text** you must allow with a vetted library (DOMPurify), using allowlists of tags.",
          "**Content Security Policy (CSP)** header, for example `script-src 'self'` with nonces, which blocks inline and third-party scripts even if injection occurs. It is a second line of defense, not a replacement for encoding.",
          "**HttpOnly cookies** so injected script cannot read session identifiers."
        ] },
        { t: 'h', text: 'Cross-site request forgery (CSRF)' },
        { t: 'p', text: "You are logged in to bank.example. You open evil.example, which contains a hidden form that POSTs to `bank.example/transfer`. Your browser helpfully attaches your bank cookie, and the bank sees an authenticated request. The attack abuses the fact that browsers send cookies automatically. **Fix:** `SameSite=Lax` or `Strict` cookies (the browser then withholds them on cross-site POSTs, Chromium-based browsers default to Lax for cookies without the attribute, but not every browser does, so set it explicitly), **anti-CSRF tokens** (a per-session random value that the page must echo in a header or hidden field; the attacker's site cannot read it), checking the `Origin` header, and requiring custom headers on JSON APIs. APIs using `Authorization: Bearer` headers rather than cookies are not CSRF-prone, since browsers do not attach those automatically." },
        { t: 'h', text: 'Server-side request forgery (SSRF)' },
        { t: 'p', text: "Your service fetches a URL supplied by the user (a webhook target, an image-from-URL feature, a PDF renderer). The attacker supplies `http://169.254.169.254/latest/meta-data/iam/security-credentials/`, the cloud metadata endpoint reachable from inside the instance, and your server happily returns its own cloud credentials. Or they target `http://localhost:6379` or internal admin services that trust the network. Capital One's 2019 breach is the best-known case involving an SSRF-style flaw reaching cloud credentials." },
        { t: 'list', ordered: false, items: [
          "**Allowlist** the destination hosts or schemes where possible; otherwise resolve DNS yourself, reject private, loopback and link-local ranges (10/8, 172.16/12, 192.168/16, 127/8, 169.254/16), and connect to the resolved IP (defeating DNS rebinding). Do not follow redirects blindly.",
          "Run fetchers in an **isolated network segment** with egress filtering and no credentials.",
          "On AWS, require **IMDSv2** (session-token based metadata) which blocks simple SSRF reads, and give instance roles minimal permissions."
        ] },
        { t: 'h', text: 'Other items to name-drop with a fix' },
        { t: 'table', head: ['Risk', 'What it looks like', 'Fix'], rows: [
          ['Cryptographic failures', 'Plain HTTP, passwords with MD5, hard-coded keys, unencrypted PII', 'TLS everywhere, strong algorithms, managed keys, encrypt sensitive fields at rest'],
          ['Insecure design', 'No rate limit on password reset, no abuse cases considered', 'Threat modeling in design review, secure defaults, limits and quotas'],
          ['Security misconfiguration', 'Public bucket, default admin password, verbose stack traces, open debug port', 'Infrastructure as code with policy checks, hardened baselines, disable defaults'],
          ['Vulnerable and outdated components', 'Known-CVE library in production (Log4Shell in 2021 is the famous one)', 'Dependency scanning (Dependabot, Snyk), SBOM, patch SLAs, minimal base images'],
          ['Authentication failures', 'Credential stuffing, no MFA, session fixation', 'MFA, breached-password checks, rate limiting and lockout, rotate session id at login'],
          ['Logging and monitoring failures', 'Breach unnoticed for months', 'Audit logs, alerts on anomalies ([[observability]])'],
          ['Software and data integrity failures', 'Unsigned updates, compromised CI pipeline, insecure deserialization', 'Signed artifacts, protected CI, pinned dependencies, never deserialise untrusted native objects']
        ], caption: 'Names follow the 2021 OWASP Top 10 edition; later editions reorder and rename some categories, but these themes persist.' },
        { t: 'callout', kind: 'tip', title: 'One principle covers injection, XSS and SSRF', text: "**Never let data cross into a code or command context unescaped.** Keep data and instructions separate (parameterized queries, output encoding, allowlisted URLs). Validate input for shape and size at the boundary, but do not rely on validation or a blocklist alone: attackers are better at finding encodings than you are at listing them." }
      ]
    },
    {
      id: 'encryption',
      title: 'Encryption: in transit, at rest, and the key problem',
      blocks: [
        { t: 'h', text: 'In transit: TLS everywhere' },
        { t: 'p', text: "Any network can be read or modified between two points. **TLS** gives confidentiality, integrity and server authentication; the handshake agrees on keys using asymmetric cryptography, then bulk traffic uses a fast symmetric cipher ([[https-tls]]). Use TLS 1.2 or 1.3 only, automatic certificate renewal (Let's Encrypt, ACM), **HSTS** to stop downgrade to HTTP, and encrypt traffic *between* internal services too, because the 'trusted internal network' is where attackers move laterally (mTLS from a [[service-mesh]]). Explore the handshake below." },
        { t: 'viz', id: 'tls-handshake', caption: 'Step through the TLS handshake and notice where the certificate is verified and where the symmetric session key is established.' },
        { t: 'h', text: 'At rest: disk, database and field level' },
        { t: 'p', text: "Encryption at rest protects data if someone obtains disks, snapshots or backups (a stolen drive, a leaked snapshot, a decommissioned machine). Layers, from coarse to fine:" },
        { t: 'list', ordered: false, items: [
          "**Full-disk or volume encryption** (AWS EBS encryption, LUKS): transparent, protects against physical theft, does nothing against a compromised running server.",
          "**Database or storage encryption** (Transparent Data Encryption, S3 server-side encryption): same threat model, usually one checkbox. Encrypt backups too ([[disaster-recovery]]).",
          "**Application-level or field-level encryption**: the app encrypts sensitive columns (card numbers, national ids) before writing. Even a database admin or SQL injection reads ciphertext. Costs: you lose the ability to query or index the plaintext, and you now run key management.",
          "**Client-side (end-to-end) encryption**: only the users hold keys, so even the operator cannot read the data. Strongest, but search, recovery and sharing get hard ([[cs-chat-system]] discusses it)."
        ] },
        { t: 'h', text: 'Envelope encryption: how KMS systems work' },
        { t: 'p', text: "Encrypting 10 TB directly with a master key held in a hardware security module would be slow, and the key should never leave the HSM. **Envelope encryption** solves it with two key levels:" },
        { t: 'steps', title: 'Envelope encryption, step by step', items: [
          { title: 'Generate a data key', text: 'The app asks the key management service (AWS KMS, Google Cloud KMS, Azure Key Vault, HashiCorp Vault Transit) for a fresh **data encryption key (DEK)**, for example a 256-bit AES key. The service returns it twice: plaintext and encrypted under a **key encryption key (KEK)** that never leaves the KMS.' },
          { title: 'Encrypt locally', text: 'The app encrypts the file or record with the plaintext DEK using an authenticated cipher such as AES-256-GCM (which also detects tampering), then **discards the plaintext DEK** from memory.' },
          { title: 'Store together', text: 'Store the ciphertext next to the encrypted DEK. Neither is useful alone.' },
          { title: 'Decrypt', text: 'To read, the app sends the encrypted DEK to KMS, which checks the caller\'s IAM permission, logs the request, and returns the plaintext DEK. The app decrypts and again discards it.' }
        ] },
        { t: 'p', text: "Benefits: the master key stays in the HSM; each object or tenant can have its own DEK, so one leaked DEK exposes little; **rotating the KEK** needs re-encrypting only the small DEKs, not 10 TB; every decryption is an auditable event; and **revoking a tenant's key** makes its data unreadable (crypto-shredding, useful for deletion requirements). Cost: a KMS call per decryption, so cache DEKs briefly in memory." },
        { t: 'callout', kind: 'warn', title: 'Encryption moves the problem to key management', text: "If the key sits next to the data (in the same repo, same bucket, same server environment variable), the encryption is decoration. Keys belong in a KMS or HSM with separate permissions from the data, an audit log, and rotation. Always ask: who can call decrypt?" }
      ]
    },
    {
      id: 'hashing-secrets',
      title: 'Hashing passwords, and managing secrets',
      blocks: [
        { t: 'h', text: 'Hashing is not encrypting' },
        { t: 'p', text: "**Encryption** is reversible with a key: you must get the data back. **Hashing** is a one-way function: you only need to check whether a presented value matches. Passwords never need to be recovered, only verified, so they are **hashed**. If you can email a user their password, you are storing it wrongly. The reason is the day your database leaks: you want the attacker to learn nothing usable." },
        { t: 'p', text: "A general hash such as SHA-256 is designed to be **fast**: a modern GPU computes billions per second, so an attacker with a stolen table tries every common password in minutes. Password hashing needs the opposite: deliberately **slow and memory-hungry**, with a unique random **salt** per user so identical passwords produce different hashes and precomputed rainbow tables are useless." },
        { t: 'table', head: ['Algorithm', 'Notes'], rows: [
          ['Argon2id', 'Winner of the Password Hashing Competition (2015). Tunable memory, time and parallelism; memory hardness resists GPU and ASIC attacks. First choice for new systems; OWASP gives minimum parameter sets (around 19 MiB memory with 2 iterations is one of them).'],
          ['scrypt', 'Memory-hard, widely available, solid alternative.'],
          ['bcrypt', 'Old but sound; adaptive cost factor (work doubles per +1; costs of 10 to 12 or higher were typical, retune over time). Truncates inputs at 72 bytes, which matters for long passphrases.'],
          ['PBKDF2', 'Acceptable where FIPS compliance is required; needs a high iteration count (hundreds of thousands), and is weaker against GPUs.'],
          ['MD5, SHA-1, plain SHA-256', 'Never for passwords: too fast and unsalted by default.']
        ] },
        { t: 'code', lang: 'python', caption: 'Verifying a password: the salt and parameters are stored inside the hash string, so verify() needs only the stored value.', code: 'from argon2 import PasswordHasher  # pip install argon2-cffi\nph = PasswordHasher()                # sensible defaults, Argon2id\nstored = ph.hash("correct horse battery staple")\n# stored looks like: $argon2id$v=19$m=65536,t=3,p=4$<salt>$<hash>\nph.verify(stored, "correct horse battery staple")  # True or raises VerifyMismatchError\nph.check_needs_rehash(stored)        # upgrade parameters at next successful login' },
        { t: 'p', text: "Add a server-side **pepper** (a secret key held in a KMS, mixed in before hashing) if you want defense against a database-only leak. Tune the cost so a single hash takes roughly 100 to 500 ms on your hardware, and remember that login endpoints are now CPU-expensive: rate limit them, or an attacker can use them for denial of service. Better still, delegate to an identity provider ([[authn-authz]])." },
        { t: 'h', text: 'Secrets management' },
        { t: 'p', text: "Database passwords, API keys, signing keys, TLS private keys and tokens are **secrets**. The rules are simple and routinely broken: **never in source code or git history** (bots scan public repos within minutes of a push), never in container images, never in plaintext in logs, and not in long-lived environment variables copied around by hand." },
        { t: 'list', ordered: false, items: [
          "**Store** in a dedicated system: HashiCorp Vault, AWS Secrets Manager or Parameter Store, Google Secret Manager, Azure Key Vault, Kubernetes Secrets backed by an external KMS (base64 in etcd is encoding, not encryption, unless encryption at rest is configured).",
          "**Inject at runtime** by the platform (mounted file, sidecar, SDK call at startup) and **identify the workload** with its cloud role or Kubernetes service account rather than another static secret. This breaks the 'secret zero' chicken and egg problem.",
          "**Prefer dynamic, short-lived credentials.** Vault can mint a database user valid for one hour per application instance, then delete it. A leak expires by itself, and audit shows exactly which instance used which credential.",
          "**Rotate** on a schedule and on suspicion, without downtime: support two valid versions during the changeover.",
          "**Scan and prevent**: pre-commit and CI secret scanners (gitleaks, truffleHog, GitHub secret scanning), and treat any leaked secret as compromised and revoke it. Deleting the commit does not help."
        ] }
      ]
    },
    {
      id: 'ddos',
      title: 'DDoS mitigation: layers, not a button',
      blocks: [
        { t: 'p', text: "A **distributed denial-of-service** attack tries to exhaust something you need to serve users (bandwidth, connection tables, CPU, database) using traffic from thousands or millions of compromised machines, so blocking one IP does nothing. The largest attacks reported publicly are measured in terabits per second; GitHub reported a memcached-amplification attack of about 1.35 Tbps in 2018. You cannot out-provision that with your own servers, so defense is layered, with the cheapest and widest layer outermost." },
        { t: 'diagram', dir: 'LR', caption: 'DDoS defense in layers. Each layer removes a class of attack so the next layer sees less, and only legitimate-looking traffic reaches the origin.', nodes: [
          { id: 'atk', label: 'Attack + real users', kind: 'user' },
          { id: 'any', label: 'Anycast edge + scrubbing', kind: 'cdn', sub: 'L3/L4 floods absorbed' },
          { id: 'waf', label: 'WAF + bot management', kind: 'gateway', sub: 'L7 rules, rate limits, challenges' },
          { id: 'cache', label: 'CDN cache', kind: 'cache', sub: 'serves repeat requests' },
          { id: 'lb', label: 'Load balancer', kind: 'lb', sub: 'connection limits, SYN cookies' },
          { id: 'app', label: 'Autoscaled origin', kind: 'service', sub: 'per-user quotas, load shedding' }
        ], edges: [
          { from: 'atk', to: 'any' }, { from: 'any', to: 'waf', label: 'clean traffic' }, { from: 'waf', to: 'cache' }, { from: 'cache', to: 'lb', label: 'cache misses only' }, { from: 'lb', to: 'app' }
        ] },
        { t: 'table', head: ['Layer', 'Attack examples', 'Defenses'], rows: [
          ['Volumetric (L3/L4)', 'UDP floods, DNS or NTP or memcached amplification (small request, huge reflected response)', 'Anycast networks that spread traffic across many points of presence and absorb it, upstream scrubbing, provider-level filtering (Cloudflare, AWS Shield, Google Cloud Armor, Akamai). Close unused UDP services; no open resolvers.'],
          ['Protocol', 'SYN floods, connection exhaustion, slowloris (slow requests that hold connections)', 'SYN cookies, tight connection and header timeouts, connection limits per IP, load balancers that terminate and buffer'],
          ['Application (L7)', 'HTTP floods that look legitimate: thousands of requests to /search or /login', 'WAF rules, per-IP and per-key rate limiting ([[rate-limiting-algorithms]]), bot detection and challenges (CAPTCHA, proof of work), caching expensive pages ([[cdn]], [[caching-fundamentals]])'],
          ['Origin protection', 'Attackers bypass the CDN by hitting your origin IP directly', 'Accept traffic only from the CDN (allowlisted ranges, authenticated origin pulls, private connectivity); never publish the origin address']
        ] },
        { t: 'p', text: "A **web application firewall (WAF)** inspects HTTP requests against rules: known attack signatures for SQL injection or XSS, managed rule sets (the OWASP Core Rule Set, AWS Managed Rules), geo and IP reputation, and rate-based rules. It reduces risk and buys time against a new vulnerability (a 'virtual patch'), but it is **not a fix**: determined attackers evade signatures, and the vulnerable code is still there." },
        { t: 'h', text: 'Absorbing what gets through' },
        { t: 'list', ordered: false, items: [
          "**Make expensive things cheap or optional.** Cache search results, put heavy work behind a queue, require authentication before costly operations.",
          "**Graceful degradation and load shedding** ([[timeouts-load-shedding]]): when overloaded, drop low-priority traffic and keep core flows alive.",
          "**Autoscale with limits** ([[auto-scaling]]): scaling absorbs part of an attack but turns an outage into a huge cloud bill (the 'denial of wallet'), so set maximums and budget alerts.",
          "**Have a runbook** and the vendor's emergency contact before the attack. Under-attack modes (challenge everyone, block regions with no customers) are blunt but effective."
        ] }
      ]
    },
    {
      id: 'least-privilege-audit',
      title: 'Least privilege, defense in depth and audit logging',
      blocks: [
        { t: 'h', text: 'Least privilege' },
        { t: 'p', text: "Every user, service and process should hold exactly the permissions needed for its job, for as short a time as needed. The web tier does not need the ability to drop tables; the image resizer needs read on one bucket, not `s3:*` on the account. The payoff is **blast radius**: when (not if) something is compromised, the attacker inherits only that component's rights, and lateral movement is limited." },
        { t: 'list', ordered: false, items: [
          "**Per-service identities** with narrow IAM policies; no shared admin credentials; separate production and staging accounts.",
          "**Network segmentation:** databases reachable only from the app tier; default-deny security groups; private subnets; egress filtering so a compromised host cannot call out freely (also an SSRF mitigation).",
          "**Time-bound elevated access:** engineers request production access just-in-time, with approval, expiring automatically, rather than holding standing admin rights.",
          "**Separation of duties** for the most sensitive actions (two-person approval for key deletion or payment configuration changes).",
          "**Tenant isolation** in multi-tenant systems: tenant id enforced in every query and data key per tenant ([[multi-tenancy]])."
        ] },
        { t: 'h', text: 'Audit logging' },
        { t: 'p', text: "When something goes wrong, the questions are: who did what, to which resource, from where, and when, and was it allowed? An **audit log** is an append-only record of security-relevant events: logins and failures, permission changes, access to sensitive records, key usage, admin actions, configuration changes. It differs from debug logs: it is structured, complete, tamper-resistant and retained for compliance periods (often a year or more)." },
        { t: 'list', ordered: false, items: [
          "**Content:** actor (user or service id), action, target resource, outcome, timestamp from a reliable clock, source IP and request id for correlation with traces ([[observability]]). **Never log** passwords, tokens, full card numbers or secrets.",
          "**Integrity:** ship logs off the host immediately to a separate account with write-only permissions for the app, and with immutable storage (object lock). An attacker who gains root should not be able to erase their tracks. Some systems chain log entries by hash to make tampering evident.",
          "**Alerting:** logs nobody reads are useless. Alert on impossible travel, many failed logins, privilege escalations, and access outside business patterns. Cloud trails (AWS CloudTrail) and KMS key usage are high-value sources.",
          "**Privacy:** audit logs contain personal data; apply retention limits and access control to the logs themselves."
        ] }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs',
      blocks: [
        { t: 'table', head: ['Control', 'Gain', 'Cost'], rows: [
          ['Field-level encryption', 'Database compromise or SQL injection yields ciphertext', 'No indexing or search on plaintext, key management and KMS latency'],
          ['mTLS everywhere', 'Strong service identity, encrypted east-west traffic', 'Certificate lifecycle (largely solved by a mesh), CPU, debugging is harder'],
          ['Slow password hashing', 'Stolen database is expensive to crack', 'Login CPU cost, so rate limit; tune parameters over time'],
          ['WAF', 'Blocks known attacks, buys time for patching', 'False positives block real users; tuning effort; not a substitute for fixing code'],
          ['Short-lived credentials and rotation', 'Leaked secrets expire quickly', 'More moving parts; outage risk if renewal breaks (alert on expiry)'],
          ['Detailed audit logging', 'Forensics, compliance, deterrence', 'Storage cost, privacy obligations, and log volume to analyse']
        ] },
        { t: 'p', text: "Security is a **risk and cost decision**, not an absolute. A static marketing site and a payments platform deserve different spending. But a few controls are cheap enough to be non-negotiable everywhere: TLS, parameterized queries, per-object access checks, password hashing, no secrets in git, least-privilege roles, MFA for admins, patching and backups. The expensive controls (HSMs, field encryption, dedicated security teams) should be justified by what the data is worth to an attacker and what a breach would cost you in law, money and trust. Security also fights usability: friction such as frequent MFA prompts drives users toward insecure workarounds, so pick controls that are hard to bypass *and* easy to follow." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**AWS KMS, Google Cloud KMS, Azure Key Vault** implement envelope encryption with IAM-controlled, audited key use; most managed storage services (S3, EBS, RDS, BigQuery) integrate with them so encryption at rest is a configuration option.",
          "**HashiCorp Vault** provides secret storage, dynamic database and cloud credentials, a Transit engine for encryption-as-a-service and PKI for short-lived certificates.",
          "**Cloudflare, Akamai, AWS (Shield, CloudFront, WAF) and Google Cloud Armor** run large anycast edge networks that absorb volumetric attacks; their WAFs ship managed rules and rate-based rules.",
          "**Let's Encrypt** made free, automated certificates normal, so there is no reason for plain HTTP; browsers mark it as unsafe and HSTS preload lists enforce HTTPS for many domains.",
          "**Google's BeyondCorp** moved to a zero-trust model: access decisions by user and device identity per request instead of 'inside the network equals trusted'. **Zero trust** is the broader principle: never trust, always verify, authenticate every hop.",
          "**GitHub** scans pushes for known token formats and notifies providers so leaked keys are revoked; **Dependabot** and similar tools automate dependency patches (relevant to the Log4Shell lesson).",
          "**Breach lessons often taught:** Equifax 2017 (an unpatched web framework vulnerability) and Capital One 2019 (an overly permissive role plus an SSRF-style flaw) illustrate outdated components and least privilege respectively."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Security is rarely the main question, but unprompted security awareness is a strong SDE-2 signal. Bring it up in the last five minutes of any design that touches money, identity, personal data or user-generated content: [[cs-payment-system]], [[cs-digital-wallet]], [[cs-chat-system]], [[cs-dropbox]], [[cs-url-shortener]] (open redirects and abuse), [[cs-web-crawler]] (SSRF-like behaviour). Keep it structured: *data in transit, data at rest, identity and access, input handling, abuse and DDoS, secrets, audit*." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"Security in layers. At the edge, a CDN with a WAF and rate limits absorbs DDoS and known attacks. Everything uses TLS, internally via mTLS. Identity is handled by an OIDC provider and each service checks per-object authorization. We use parameterized queries and output encoding to stop injection and XSS, and we validate and allowlist any URL we fetch to prevent SSRF. Passwords, if we store them, are Argon2id-hashed. Data at rest is encrypted with envelope encryption through KMS, secrets live in Vault or a secrets manager and are short-lived, services get least-privilege roles, and every sensitive action goes into a tamper-resistant audit log.\"" },
        { t: 'h', text: 'Follow-ups to be ready for' },
        { t: 'list', ordered: false, items: [
          "**Hashing vs encryption for passwords?** Hash: one-way, slow, salted. You never need the plaintext back, and a database leak should not reveal it.",
          "**How would you protect credit card numbers?** Avoid holding them: use a payment provider's tokenization (reduces PCI scope). If you must, encrypt fields with envelope encryption, restrict decrypt permission to one service and log each use.",
          "**How do you stop SQL injection even if a developer slips?** Parameterized queries by default, ORM, least-privilege DB account, WAF as backup, SAST in CI.",
          "**A service needs a database password. How does it get it?** Platform identity authenticates it to the secrets manager, which returns a short-lived credential; nothing in code or image.",
          "**How would you survive a 1 Tbps DDoS?** You do not; the edge provider's anycast network absorbs it. Protect the origin so traffic must come through the edge, cache aggressively, and set up rate limits and a runbook."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Security by obscurity.** Hidden URLs, unguessable but unchecked ids, 'nobody knows this endpoint exists'. Assume the attacker knows your design; protect with controls.",
          "**Client-side only validation or authorization.** Anything enforced in the browser or app is a suggestion; enforce on the server.",
          "**Blocklists instead of allowlists.** Filtering `<script>` misses a hundred other vectors. Allow known-good, encode the rest.",
          "**Encrypting but keeping the key next to the data,** or checking the key into the repository.",
          "**Using a fast hash or reversible encryption for passwords,** and unsalted hashes.",
          "**Logging sensitive data** (tokens, passwords, full request bodies) so the logging system becomes the breach.",
          "**Overbroad IAM wildcard policies** (`Action: *`, `Resource: *`) 'just to make it work' that never get tightened.",
          "**Trusting the internal network.** Flat networks and unauthenticated internal APIs turn one foothold into a full compromise.",
          "**Rolling your own crypto** or inventing a token format. Use TLS, vetted libraries, authenticated modes such as AES-GCM, and never reuse a nonce with the same key.",
          "**Treating the WAF or the penetration test as the finish line.** They find some issues at one point in time; secure design, code review, dependency hygiene and monitoring are continuous.",
          "**Forgetting abuse cases.** Features such as password reset, free trials, coupons and file upload attract fraud. Add rate limits, verification and quotas in design, not after the incident."
        ] }
      ]
    }
  ],
  takeaways: [
    'Think in layers (defense in depth) and start with a quick threat model: trust boundaries, then STRIDE at each, then pick proportional controls.',
    'Most breaches are basic: broken access control, injection, misconfiguration, outdated dependencies, leaked secrets. Fix those first.',
    'Keep data and code separate: parameterized queries stop injection, output encoding plus CSP stops XSS, SameSite cookies plus tokens stop CSRF, and allowlists plus blocked internal ranges stop SSRF.',
    'Encrypt in transit with TLS (mTLS internally) and at rest with envelope encryption via a KMS; the real work is key management and who may call decrypt.',
    'Hash passwords with a slow, salted algorithm (Argon2id, scrypt, bcrypt); never encrypt them and never use a fast hash.',
    'Secrets live in a secrets manager and are injected at runtime, ideally short-lived and dynamically issued; scan repositories and rotate on any leak.',
    'DDoS defense is layered: anycast and scrubbing at the edge, WAF and rate limits for L7, caching, protected origin, and load shedding. Autoscaling alone just inflates the bill.',
    'Give every identity least privilege and keep an immutable, off-host audit log of sensitive actions.'
  ],
  interviewQuestions: [
    { q: 'How do you store user passwords, and why not encrypt them?', level: 'SDE-2', hint: 'You only ever need to verify, not recover.', answer: ['Hash with a slow adaptive algorithm (Argon2id, scrypt, bcrypt) with a per-user random salt, tuned to roughly 100 to 500 ms per hash.', 'Encryption is reversible; if the key leaks, every password leaks. Passwords only need verification.', 'Salts defeat rainbow tables and make identical passwords hash differently; a pepper in a KMS adds protection against a database-only leak.', 'Rate limit login (hashing is CPU-heavy), check breached passwords, support MFA, and upgrade the hash parameters on next login.', 'Better: delegate to an identity provider.'] },
    { q: 'A feature lets users submit a URL and the server downloads an image from it. What could go wrong and how do you defend?', level: 'SDE-2', hint: 'Think of what the server can reach that the user cannot.', answer: ['SSRF: the attacker targets internal services or the cloud metadata endpoint (169.254.169.254) to steal credentials.', 'Defend: allowlist schemes and hosts if possible; resolve the DNS yourself and reject private, loopback and link-local ranges; pin the resolved IP to defeat DNS rebinding; limit redirects, response size and time.', 'Run the fetcher in an isolated network segment with no credentials and egress filtering; use IMDSv2 on AWS.', 'Validate the downloaded content (real image, re-encode it) to avoid serving malicious files.', 'Rate limit and log the feature.'] },
    { q: 'Explain envelope encryption and why cloud KMS uses it.', level: 'SDE-2', hint: 'Two levels of keys.', answer: ['A KMS-held key encryption key (never leaves the HSM) wraps per-object data encryption keys.', 'The app encrypts data locally with a plaintext DEK (AES-GCM), stores ciphertext plus the wrapped DEK, and discards the plaintext DEK.', 'To decrypt, call KMS to unwrap the DEK, which is IAM-checked and audited.', 'Advantages: large data never goes to the HSM, cheap rotation (rewrap DEKs only), per-tenant keys and crypto-shredding.', 'Cost: a KMS call on decrypt (cache DEKs briefly) and dependence on KMS availability.'] },
    { q: 'Describe a layered strategy to withstand a DDoS attack on your public API.', level: 'SDE-2', hint: 'Outermost layer absorbs the most traffic at the least cost.', answer: ['Edge: anycast CDN/DDoS provider absorbs and scrubs volumetric L3/L4 attacks; keep the origin hidden and only reachable from the edge.', 'L7: WAF and bot management, per-key and per-IP rate limits, challenges; cache what can be cached.', 'Origin: load balancer connection and timeout limits, autoscaling with a cap, per-tenant quotas and load shedding to keep core flows alive.', 'Operational: monitoring and alerting, runbook, and vendor escalation path; watch cost.', 'Mention amplification attacks and why you cannot rely on blocking IPs.'] }
  ],
  quiz: [
    { q: 'A login endpoint builds its query as "SELECT * FROM users WHERE name=\'" + name + "\' AND pw=\'" + pw + "\'". A tester logs in as the admin with name = admin\'-- and any password. Which fix addresses the root cause?', options: ['Add a WAF rule blocking the string --', 'Escape single quotes in the name field only', 'Use a parameterized query so the input is always treated as data', 'Hide the login endpoint behind a long URL'], answer: 2, explain: 'The comment sequence ends the query early and drops the password check. Parameterized queries separate code from data, which removes the entire class of bug. WAF rules and ad hoc escaping are bypassable, and obscurity is not a control.' },
    { q: 'An engineer proposes storing passwords as SHA-256(password + salt) with a unique salt per user, since "salted SHA-256 is secure". What is the main weakness?', options: ['SHA-256 is broken and collisions are easy', 'Salts must be shared across users', 'SHA-256 is extremely fast, so an attacker with the leaked table can test billions of guesses per second on GPUs; a slow memory-hard function is needed', 'Salted hashes cannot be verified at login'], answer: 2, explain: 'The salt defeats rainbow tables but not brute force, which is fast against a fast hash. Argon2id, scrypt or bcrypt make each guess expensive in time and memory. SHA-256 is not broken; it is simply the wrong tool for passwords.' },
    { q: 'Your app stores sessions in a cookie without SameSite and has a state-changing POST /transfer endpoint authenticated only by that cookie. Which attack is possible?', options: ['SQL injection', 'CSRF: another site can cause the victim\'s browser to send the request with the cookie attached', 'SSRF against the metadata service', 'Slowloris'], answer: 1, explain: 'Browsers attach cookies automatically to requests to your domain, even those triggered from another site. SameSite=Lax/Strict, anti-CSRF tokens and Origin checks stop it. Bearer tokens in headers are not attached automatically, so token-based APIs are not exposed to this attack.' },
    { q: 'Your database volume is encrypted at rest (TDE enabled). An attacker exploits SQL injection and dumps the customers table. What does the disk encryption do?', options: ['Nothing: the database decrypts data transparently for any authorized connection, including the injected query', 'It returns ciphertext to the attacker', 'It blocks the query', 'It rotates the key automatically'], answer: 0, explain: 'Encryption at rest protects against stolen disks and snapshots, not against a compromised application path. The running database serves plaintext to whoever it believes is authorised. Field-level encryption with separately controlled keys, plus parameterized queries, addresses this threat.' },
    { q: 'During a 300 Gbps UDP amplification flood, your team enables aggressive autoscaling on the origin. What happens?', options: ['The flood is absorbed and the service stays up at no extra cost', 'The attack saturates network links before reaching your app, and autoscaling mostly inflates cost; the defense belongs at the anycast edge or scrubbing provider', 'Autoscaling blocks the attacking IPs', 'The attack is converted to harmless traffic by the load balancer'], answer: 1, explain: 'Volumetric attacks fill upstream bandwidth, so adding servers behind the same pipe does not help. Layer-3/4 mitigation needs to happen at a network with more capacity than the attack (anycast CDN or scrubbing center). Autoscaling is a useful L7 absorber, with a spending cap.' },
    { q: 'A service account for an image-resizing worker has the AWS policy Action:* on Resource:*. The worker is compromised through a vulnerable library. Which principle was violated and what is the consequence?', options: ['Separation of duties, so logging is disabled', 'Least privilege, so the attacker inherits full account control instead of access to one bucket', 'Defense by obscurity, so the library was public', 'Encryption in transit, so traffic was visible'], answer: 1, explain: 'A compromised component inherits its permissions. A resizer should have read on an input bucket and write on an output bucket only. Broad wildcard roles turn a small foothold into account takeover; narrow policies cap the blast radius.' }
  ],
  flashcards: [
    { front: 'Defense in depth', back: 'Layer independent controls (edge, WAF, authentication, authorization, encryption, least privilege, monitoring) so one failure does not mean a breach.' },
    { front: 'STRIDE', back: 'Threat categories: Spoofing, Tampering, Repudiation, Information disclosure, Denial of service, Elevation of privilege. Walk each across every trust boundary.' },
    { front: 'How to stop SQL injection', back: 'Use parameterized queries (data never becomes SQL text), least-privilege DB accounts, allowlist for identifiers, and treat a WAF only as a backup.' },
    { front: 'XSS defenses', back: 'Context-aware output encoding (framework default), sanitise rich text with an allowlist, Content Security Policy, and HttpOnly cookies.' },
    { front: 'CSRF defenses', back: 'SameSite cookies, anti-CSRF tokens, Origin checks. Bearer-token APIs that do not use cookies are not exposed.' },
    { front: 'SSRF', back: 'The server is tricked into requesting internal or metadata URLs. Fix with host allowlists, blocking private ranges after DNS resolution, isolated fetchers and IMDSv2.' },
    { front: 'Envelope encryption', back: 'A KMS-held key encrypts per-object data keys; data is encrypted locally with the data key (AES-GCM). Enables cheap rotation, per-tenant keys and audited decryption.' },
    { front: 'Why hash passwords instead of encrypting?', back: 'Only verification is needed. Hashes are one-way and slow, so a leaked database does not reveal passwords; encryption is reversible if the key leaks.' },
    { front: 'Argon2id, bcrypt, scrypt', back: 'Deliberately slow, salted password hashes; Argon2id and scrypt are memory-hard, which resists GPU cracking. Never use MD5 or plain SHA for passwords.' },
    { front: 'Layers of DDoS protection', back: 'Anycast edge and scrubbing for volumetric attacks, WAF plus rate limits and bot detection for L7, caching, hidden origin, and load shedding.' },
    { front: 'Least privilege', back: 'Grant each identity only the permissions and duration its job needs, to limit blast radius and lateral movement after a compromise.' },
    { front: 'What belongs in an audit log?', back: 'Who did what to which resource, when, from where, and the outcome, in append-only storage shipped off-host. Never secrets or passwords.' }
  ],
  resources: [
    { title: 'OWASP Top 10', url: 'https://owasp.org/Top10/', type: 'docs', author: 'OWASP', why: 'The canonical, regularly updated list of web risks with examples and prevention guidance.', free: true },
    { title: 'OWASP Cheat Sheet Series: Password Storage', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Password_Storage_Cheat_Sheet.html', type: 'docs', author: 'OWASP', why: 'Current recommended algorithms and parameters for Argon2id, scrypt, bcrypt and PBKDF2.', free: true },
    { title: 'OWASP Cheat Sheet: Cross-Site Request Forgery Prevention', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Cross-Site_Request_Forgery_Prevention_Cheat_Sheet.html', type: 'docs', author: 'OWASP', why: 'Token patterns, SameSite behaviour and Origin checking in one place.', free: true },
    { title: 'OWASP Cheat Sheet: Server-Side Request Forgery Prevention', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Server_Side_Request_Forgery_Prevention_Cheat_Sheet.html', type: 'docs', author: 'OWASP', why: 'Practical layered SSRF defenses with allowlisting and network controls.', free: true },
    { title: 'OWASP Cheat Sheet: Threat Modeling', url: 'https://cheatsheetseries.owasp.org/cheatsheets/Threat_Modeling_Cheat_Sheet.html', type: 'docs', author: 'OWASP', why: 'A lightweight process for threat modeling in design reviews, including STRIDE.', free: true },
    { title: 'What is Vault?', url: 'https://developer.hashicorp.com/vault/docs/what-is-vault', type: 'docs', author: 'HashiCorp', why: 'How a secrets manager issues dynamic secrets, encrypts data and audits access.', free: true }
  ],
  viz: ['tls-handshake']
});
