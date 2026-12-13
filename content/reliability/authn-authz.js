SDH.addTopic({
  id: 'authn-authz',
  track: 'reliability',
  kind: 'concept',
  title: 'AuthN & AuthZ: Sessions, JWT, OAuth2, OIDC',
  subtitle: 'Prove who is calling, decide what they may do, and do both without a database hit on every request.',
  level: 2,
  minutes: 40,
  importance: 3,
  tags: ['authentication', 'authorization', 'jwt', 'oauth2', 'oidc', 'sessions', 'rbac', 'mtls', 'sso'],
  prereqs: ['https-tls', 'stateless-vs-stateful'],
  related: ['api-gateway', 'security-fundamentals', 'rest-api-design', 'service-mesh', 'distributed-cache', 'multi-tenancy', 'api-design-best-practices', 'proxies', 'rate-limiting-algorithms'],
  summary: 'Authentication (AuthN) establishes who the caller is; authorization (AuthZ) decides what that caller may do. Server-side sessions and signed tokens (JWT) are the two ways to carry identity between requests, OAuth2 delegates limited access without sharing passwords, OIDC adds a standard identity layer on top, and mTLS or service tokens cover service-to-service calls. Most real breaches are authorization bugs, not broken crypto.',
  sections: [
    {
      id: 'intuition',
      title: 'The intuition: the hotel key card',
      blocks: [
        { t: 'p', text: "At a hotel reception you show a passport. That is **authentication**: proving you are who you claim to be. The clerk hands you a key card. The card does not contain your passport; it opens room 412 and the gym until Sunday noon. That is **authorization**: what the holder of this credential is allowed to do. Every door reader checks the card, not your face, and it does so without phoning the front desk each time. Staff cards open more doors; a card for a lost room can be deactivated at the desk, but a reader that works offline might still accept it for a while." },
        { t: 'p', text: "Every design that has users has this problem: millions of requests per second each need an answer to *who is this?* and *may they do this?*. Ask the user database on every request and you have built a bottleneck and a single point of failure ([[failure-modes-spof]]). Trust a claim in the request blindly and anyone can say 'I am the admin'. The whole topic is the collection of techniques for answering those two questions cheaply, safely, and in a way that scales across many services." },
        { t: 'table', head: ['', 'Authentication (AuthN)', 'Authorization (AuthZ)'], rows: [
          ['Question', 'Who are you?', 'What are you allowed to do?'], ['Typical mechanism', 'Password, passkey, one-time code, certificate, social login', 'Roles, permissions, policies, ownership checks, scopes'],
          ['Failure HTTP status', '401 Unauthorized (really "unauthenticated")', '403 Forbidden'], ['When it happens', 'At login and when presenting a credential', 'On every single operation on a resource'],
          ['Typical bug', 'Weak password storage, session fixation, forged token', 'Missing check: user A reads user B\'s order by changing an id (IDOR)']
        ], caption: 'Most real-world breaches are in the right-hand column. OWASP lists broken access control as the number one web risk category.' },
        { t: 'callout', kind: 'note', title: 'Three words people mix up', text: "**Authentication**: verifying identity. **Authorization**: verifying permission. **Delegation** (OAuth2): letting app X act for you on service Y with limited power, without handing X your password. OAuth2 by itself is about delegation, not login; OIDC is the part that adds login." }
      ]
    },
    {
      id: 'how-it-works',
      title: 'Sessions vs tokens: how identity travels between requests',
      blocks: [
        { t: 'p', text: "HTTP is stateless ([[stateless-vs-stateful]]), so after login the client must present something on every request that proves it is the same authenticated party. There are two families." },
        { t: 'h', text: 'Server-side sessions (opaque identifiers)' },
        { t: 'p', text: "After a successful login the server creates a random, unguessable **session id** (128 bits or more from a cryptographic random generator), stores `session_id -> {user_id, roles, created, expires}` in a session store, and sends the id in a cookie. Each request carries the cookie; the server looks up the session. The id means nothing by itself, so it leaks no information, and the server holds all the truth. **Revocation is instant**: delete the row. The cost is a lookup per request, which in practice is a fast hit on [[distributed-cache]] (Redis, typically sub-millisecond to a millisecond inside a data center). Make the cookie `HttpOnly` (JavaScript cannot read it), `Secure` (HTTPS only) and `SameSite=Lax` or `Strict` (blunts CSRF, see [[security-fundamentals]])." },
        { t: 'h', text: 'Tokens (self-contained, signed)' },
        { t: 'p', text: "The server issues a **signed token** that itself contains the identity and permissions. Any service holding the verification key can check it **without calling anyone**: verify the signature, check expiry, read the claims. This is attractive for microservices and APIs, because the token verifies locally, and no shared session store is needed. The standard format is the JSON Web Token." },
        { t: 'compare', title: 'Sessions vs JWT access tokens', items: [
          { name: 'Server-side session', pros: ['Instant revocation and forced logout: delete the record.', 'Small opaque cookie; no sensitive data on the client.', 'Permissions can change immediately (the lookup sees the latest).', 'Mature browser pattern, easy to get right with a framework.'], cons: ['Needs a shared, highly available session store; every request pays a lookup.', 'Awkward across domains and for third-party API clients and mobile apps.', 'Stateful: the store is a dependency to scale and replicate.'], useWhen: 'Classic server-rendered web apps and first-party SPAs behind one domain; the safe default for browsers.' },
          { name: 'JWT (signed, self-contained)', pros: ['Stateless verification: any service with the public key validates it locally.', 'Easy to pass across services and domains; fits APIs and mobile.', 'No store on the hot path.'], cons: ['Cannot be revoked before expiry unless you add a denylist (reintroducing state).', 'Claims go stale: a user demoted at 10:00 keeps old roles until the token expires.', 'Bigger on the wire (hundreds of bytes in every request header).', 'Easy to misuse: wrong algorithm handling, missing audience checks, tokens in localStorage.'], useWhen: 'Service-to-service and API access with short lifetimes (5 to 15 minutes), paired with refresh tokens that are revocable.' }
        ] },
        { t: 'callout', kind: 'sde2', title: 'The usual production answer is both', text: "Short-lived access token (JWT, 5 to 15 minutes) for fast stateless checks at the edge and between services, plus a long-lived, **opaque, revocable refresh token** stored server-side and rotated on use. Revocation latency is bounded by the access token's lifetime, and the hot path has no database call. The session store still exists, but it is hit once every few minutes per user, not on every request." },
        { t: 'h', text: 'Anatomy of a JWT, field by field' },
        { t: 'p', text: "A JWT is three base64url strings separated by dots: `header.payload.signature`. They are **encoded, not encrypted**: anyone can decode and read them. Here is a real one, with the example signature shortened:" },
        { t: 'code', lang: 'text', caption: 'A JWT (signature abbreviated). Paste the first two parts into any base64url decoder to read them.', code: 'eyJhbGciOiJSUzI1NiIsInR5cCI6IkpXVCIsImtpZCI6ImstMjAyNi0wMSJ9\n.eyJpc3MiOiJodHRwczovL2F1dGguZXhhbXBsZS5jb20iLCJzdWIiOiJ1c2VyXzg4NDEiLCJhdWQiOiJvcmRlcnMtYXBpIiwiZXhwIjoxNzY3MjI2MjAwLCJpYXQiOjE3NjcyMjUzMDAsInNjb3BlIjoib3JkZXJzOnJlYWQgb3JkZXJzOndyaXRlIn0\n.<signature bytes: RSA-SHA256 over "header.payload">' },
        { t: 'code', lang: 'json', caption: 'Decoded header and payload.', code: '// HEADER\n{ "alg": "RS256", "typ": "JWT", "kid": "k-2026-01" }\n\n// PAYLOAD (claims)\n{\n  "iss": "https://auth.example.com",\n  "sub": "user_8841",\n  "aud": "orders-api",\n  "exp": 1767226200,\n  "iat": 1767225300,\n  "scope": "orders:read orders:write"\n}' },
        { t: 'table', head: ['Field', 'Meaning', 'What the verifier must do'], rows: [
          ['alg', 'Signing algorithm: RS256 means RSA with SHA-256 (asymmetric); HS256 means HMAC with a shared secret.', 'Never trust the token to choose. Allow only the algorithms you expect and reject `none`.'],
          ['kid', 'Key id: which signing key was used, so keys can be rotated.', 'Look up the public key in the issuer\'s JWKS (a published list of public keys), cache it, refresh on unknown kid.'],
          ['iss', 'Issuer: who minted the token.', 'Compare with the exact expected issuer string.'],
          ['sub', 'Subject: the user (or service) id the token is about.', 'Use as the identity. Never use mutable values like email as the key.'],
          ['aud', 'Audience: which service the token is meant for.', 'Reject if this service is not in the audience. Prevents a token for one API being replayed against another.'],
          ['exp', 'Expiry time as Unix seconds. 1767226200 is 2026-01-01 00:10:00 UTC.', 'Reject after this time, allow a few seconds of clock skew ([[time-and-clocks]]).'],
          ['iat', 'Issued-at. Here 1767225300, 2025-12-31 23:55:00 UTC, so lifetime is 900 s = 15 minutes.', 'Optionally reject tokens that claim to be issued in the future or too long ago.'],
          ['scope', 'Delegated permissions the token carries.', 'Check that the operation needs a scope present here, in addition to resource-level checks.']
        ], caption: 'Also common: nbf (not before), jti (unique id, useful for denylists and replay detection), and custom claims such as roles or tenant id.' },
        { t: 'p', text: "The signature is computed over the exact bytes `base64url(header) + '.' + base64url(payload)` with the issuer's private key. Verification recomputes and compares using the public key. If a single character of the payload changes, verification fails. That gives **integrity and authenticity, not confidentiality**: never put secrets, card numbers or sensitive personal data in a JWT payload." },
        { t: 'h', text: 'JWT pitfalls that show up in real vulnerabilities' },
        { t: 'list', ordered: false, items: [
          "**`alg: none`.** The spec allows an unsecured JWT. Libraries that obey the token's own header would accept a forged token with no signature. Fix: verify against an allowlist of algorithms you configured, never one read from the token.",
          "**Algorithm confusion (RS256 vs HS256).** If a server expects RS256 but accepts HS256, an attacker signs a token with HMAC using the *public key* (which is public) as the secret. Same fix: pin the algorithm per key.",
          "**Skipping `aud` and `iss` checks.** A token minted for another service, or by another tenant of the same identity provider, is accepted.",
          "**No revocation story.** A stolen 24-hour token is a 24-hour breach. Keep access tokens short, keep refresh tokens revocable, and keep a small denylist by `jti` for emergencies.",
          "**Storage in the browser.** Tokens in `localStorage` are readable by any injected script (XSS). Prefer an HttpOnly, Secure, SameSite cookie, or keep tokens on a backend-for-frontend server and give the browser only a session cookie.",
          "**Stale claims.** Roles copied into the token are frozen until expiry. For high-value checks (delete account, move money) re-check server-side."
        ] }
      ]
    },
    {
      id: 'oauth-oidc',
      title: 'OAuth2 and OpenID Connect',
      blocks: [
        { t: 'p', text: "You click 'Connect your calendar' in a scheduling app. The scheduler must read your Google Calendar, but you will not hand over your Google password: it would give the app full account power, you could not revoke just that app, and the app would store a secret it should never see. **OAuth 2.0** (RFC 6749) solves this: the app obtains a limited, revocable **access token** from the service's authorization server after you approve a specific scope such as `calendar.readonly`. Four roles appear in every flow." },
        { t: 'list', ordered: false, items: [
          "**Resource owner**: the user.", "**Client**: the app asking for access (a web app, SPA, mobile app).", "**Authorization server (AS)**: authenticates the user, asks for consent, issues tokens (Keycloak, Auth0, Okta, Google, Microsoft Entra ID, AWS Cognito).", "**Resource server (RS)**: the API that accepts access tokens."
        ] },
        { t: 'h', text: 'The authorization code flow with PKCE' },
        { t: 'p', text: "This is the flow to use for browser apps, SPAs, mobile apps and, in current guidance (OAuth 2.0 Security Best Current Practice, RFC 9700 and the OAuth 2.1 draft), for nearly everything with a user. The implicit flow, which returned tokens in the URL, is deprecated; the password grant, where a client collects the user's password, is as well. **PKCE** (Proof Key for Code Exchange, RFC 7636, pronounced 'pixie') binds the code to the client that asked for it, so a stolen code is useless to an attacker." },
        { t: 'sequence', caption: 'Authorization code flow with PKCE. The code travels through the browser (visible, interceptable); the tokens travel over a direct back-channel and are only issued to whoever proves knowledge of the code_verifier.', actors: [{ id: 'u', label: 'User + browser' }, { id: 'c', label: 'Client app' }, { id: 'as', label: 'Authorization server' }, { id: 'rs', label: 'Resource server (API)' }], steps: [
          { from: 'c', to: 'c', text: 'Generate random code_verifier, compute code_challenge = BASE64URL(SHA256(verifier))', note: 'verifier dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk gives challenge E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM (RFC 7636 example)' },
          { from: 'u', to: 'as', text: 'Redirect to /authorize?response_type=code&client_id&redirect_uri&scope&state&code_challenge&code_challenge_method=S256' },
          { from: 'as', to: 'u', text: 'Login page, then consent screen (scopes)', dashed: true, note: 'the user types the password here, only to the AS' },
          { from: 'as', to: 'u', text: 'Redirect to redirect_uri?code=abc123&state=xyz', dashed: true, note: 'client must verify state matches (CSRF defence)' },
          { from: 'c', to: 'as', text: 'POST /token: grant_type=authorization_code, code, redirect_uri, code_verifier', note: 'server hashes verifier and compares with stored challenge' },
          { from: 'as', to: 'c', text: 'access_token (15 min), refresh_token, id_token (if OIDC)', dashed: true },
          { from: 'c', to: 'rs', text: 'GET /orders with Authorization: Bearer <access_token>' },
          { from: 'rs', to: 'c', text: '200 OK, after validating signature, exp, aud, scope', dashed: true }
        ] },
        { t: 'p', text: "Why each piece exists: the **`state`** parameter ties the response to the request the client started (it blocks cross-site request forgery on the redirect). The **exact-match `redirect_uri`** registered in advance stops the AS sending the code to an attacker's URL. The **code** is short-lived (about a minute) and single-use. **PKCE** defeats an attacker who intercepts the code (a malicious app registered for the same custom URL scheme on a phone, or a log containing the redirect), because without the original `code_verifier` the token endpoint refuses. Confidential clients with a server-side secret also authenticate at the token endpoint; public clients (SPAs, mobile) have no secret, so PKCE is what protects them." },
        { t: 'h', text: 'Other grants and tokens' },
        { t: 'table', head: ['Grant / token', 'Used for', 'Notes'], rows: [
          ['Authorization code + PKCE', 'User-facing apps (web, SPA, mobile)', 'The default. Browser never sees the client secret.'],
          ['Client credentials', 'Machine-to-machine: a backend job calls an API as itself, no user', 'Client authenticates with secret or private-key JWT; token has the service\'s scopes.'],
          ['Device code', 'TVs and CLIs without a keyboard or browser', 'User approves on a second device by typing a short code.'],
          ['Refresh token', 'Get a new access token without re-login', 'Long-lived; store securely, **rotate on every use** and detect reuse (reuse indicates theft: revoke the family).'],
          ['Implicit, password grants', 'Legacy', 'Deprecated. Do not design with them.']
        ] },
        { t: 'h', text: 'OpenID Connect: OAuth2 plus identity' },
        { t: 'p', text: "OAuth2 access tokens say 'the bearer may call this API', not 'this person is Priya, and she logged in just now'. Apps misused access tokens as proof of login and got hurt. **OpenID Connect (OIDC)** is a thin standard layer on OAuth2 that fixes this. You add the scope `openid`; the AS returns an **ID token**, a JWT whose audience is the *client* and whose claims describe the authentication event (`sub`, `iss`, `aud`, `exp`, `iat`, `nonce`, `auth_time`, optionally `email`, `name`). OIDC also standardises discovery (`/.well-known/openid-configuration`), the JWKS endpoint for public keys, and a `/userinfo` endpoint. Rule of thumb: **the ID token is for the client to learn who logged in; the access token is for APIs. APIs should not accept ID tokens, and clients should not parse access tokens.**" },
        { t: 'h', text: 'SSO and SAML at a glance' },
        { t: 'p', text: "**Single sign-on** means authenticating once with a central identity provider (IdP) and accessing many applications. Modern consumer and SaaS apps use OIDC for this. Enterprises still use **SAML 2.0**, an older XML-based protocol: the IdP (Okta, Microsoft Entra ID, ADFS) posts a signed XML assertion to the app (the service provider) through the browser. For a design interview you only need: SAML is XML and browser-redirect based and common in enterprise B2B; OIDC is JSON and JWT-based and easier for APIs and mobile; both let a company's employees log in to your product with their corporate identity (and offboarding becomes one switch). SCIM is the companion standard for provisioning and deprovisioning users." }
      ]
    },
    {
      id: 'authorization',
      title: 'Authorization models: RBAC, ABAC and where to enforce',
      blocks: [
        { t: 'p', text: "Knowing the caller is Priya is useless until you decide what Priya may do. Three common models, from simple to expressive:" },
        { t: 'table', head: ['Model', 'Idea', 'Example', 'Strength / weakness'], rows: [
          ['ACL (access control list)', 'Each resource lists who may do what.', 'Document 77: Priya can edit, Sam can view.', 'Precise per resource; hard to manage at scale and to answer "what can Priya access?".'],
          ['RBAC (role-based)', 'Users get roles; roles carry permissions.', 'Role `support-agent` can `orders:read` and `refunds:create`.', 'Simple, auditable, matches org charts. Role explosion when you need fine distinctions ("agent for EU orders under 500").'],
          ['ABAC (attribute-based)', 'A policy evaluates attributes of the user, resource, action and context.', 'Allow if `user.department == resource.department` and `resource.amount < user.approval_limit` and `time within business hours`.', 'Very expressive and fewer roles; harder to reason about, test and audit.'],
          ['ReBAC (relationship-based)', 'Permission derives from a graph of relationships.', 'Priya can edit a doc if she is an editor of its folder, or a member of a group that is.', 'Natural for sharing models (Google Drive, GitHub). Google\'s Zanzibar paper describes the idea; OpenFGA, SpiceDB are open implementations.']
        ] },
        { t: 'p', text: "Practical guidance: start with RBAC for coarse capabilities, add **ownership checks** in code (the user may only touch their own resources: `order.user_id == caller.sub`), and add ABAC or ReBAC rules where the product demands them. Policy engines such as **Open Policy Agent (OPA)** with the Rego language, AWS Cedar, and Casbin externalise decisions from code so rules are testable and consistent across services." },
        { t: 'callout', kind: 'warn', title: 'IDOR: the most common authorization bug', text: "`GET /orders/1042` returns the order if the caller is logged in, but never checks that order 1042 belongs to them. An attacker walks the ids 1041, 1040, 1039. Authentication passed; authorization was never done. Always check authorization **per object**, on the server, for every operation. Random ids (UUIDs) hide the problem but do not fix it." },
        { t: 'h', text: 'Where to enforce: gateway vs service' },
        { t: 'diagram', dir: 'LR', caption: 'Layered enforcement. The gateway handles identity and coarse checks once; each service enforces its own business rules because only it knows the data.', nodes: [
          { id: 'c', label: 'Client', kind: 'client' },
          { id: 'g', label: 'API gateway', kind: 'gateway', sub: 'verify token, rate limit, coarse scope' },
          { id: 'idp', label: 'Identity provider', kind: 'external', sub: 'JWKS public keys' },
          { id: 'o', label: 'Orders service', kind: 'service', sub: 'owner and role checks' },
          { id: 'p', label: 'Payments service', kind: 'service', sub: 'mTLS + service identity' },
          { id: 'pol', label: 'Policy engine (OPA)', kind: 'service', sub: 'optional central rules' }
        ], edges: [
          { from: 'c', to: 'g', label: 'Bearer token' },
          { from: 'g', to: 'idp', label: 'fetch keys (cached)', dashed: true },
          { from: 'g', to: 'o', label: 'forward + verified identity' },
          { from: 'o', to: 'p', label: 'mTLS + service token' },
          { from: 'o', to: 'pol', label: 'check', dashed: true }
        ] },
        { t: 'list', ordered: false, items: [
          "**At the gateway ([[api-gateway]]):** terminate TLS, validate token signature, expiry, issuer and audience once, reject anonymous traffic early, apply [[rate-limiting-algorithms]], and check coarse scopes ('this token may call the orders API at all'). Centralising this keeps services simpler and consistent.",
          "**In every service:** fine-grained and resource-level decisions (ownership, tenant isolation, business rules). The gateway cannot know that order 1042 belongs to user 8841. Never rely only on the perimeter: if an attacker or a bug reaches a service directly, a hard shell with a soft interior falls over. This is **defense in depth** and the zero-trust principle: authenticate and authorize every hop.",
          "**Pass identity down:** forward the validated user identity (a signed internal token or the original token) so downstream services know the *end user*, not only the calling service. Avoid the 'confused deputy' mistake where a service with broad power acts for a user without checking that user's rights."
        ] }
      ]
    },
    {
      id: 'service-to-service',
      title: 'Service-to-service auth and API keys',
      blocks: [
        { t: 'p', text: "Inside a system the caller is often another service. Network location (a private subnet) is not identity: one compromised pod could call everything. Options:" },
        { t: 'compare', title: 'Ways for services to authenticate each other', items: [
          { name: 'Mutual TLS (mTLS)', pros: ['Both sides present certificates, so each proves its identity at the connection level, and traffic is encrypted.', 'Automatic via a service mesh ([[service-mesh]]: Istio, Linkerd) or SPIFFE/SPIRE which issue short-lived workload certificates.', 'No bearer token to steal from logs.'], cons: ['Certificate issuance, rotation and trust bundles are real operational work without a mesh.', 'Identifies the *service*, not the end user, so you still need user context.', 'Terminating proxies and load balancers complicate end-to-end identity.'], useWhen: 'East-west traffic inside a platform where a mesh or SPIFFE is available. See [[https-tls]] for the handshake that mTLS extends.' },
          { name: 'Service tokens (OAuth2 client credentials / signed JWTs)', pros: ['Works across networks, clouds and teams; easy to scope and audit.', 'Short-lived tokens issued by the same IdP as users.', 'Can carry both service identity and a user subject (token exchange).'], cons: ['Bearer tokens can be replayed if stolen; need short lifetimes and TLS.', 'Each service must fetch, cache and refresh tokens.', 'Client secrets must be stored safely ([[security-fundamentals]]).'], useWhen: 'Calls between systems that do not share a mesh, partner integrations, and when you need per-scope authorization.' },
          { name: 'Cloud IAM identities', pros: ['AWS IAM roles, GCP service accounts and Azure managed identities give workloads credentials without static secrets.', 'Permissions are policy-based and audited.'], cons: ['Tied to one cloud; cross-cloud needs federation.', 'Over-broad roles are common.'], useWhen: 'Workloads calling cloud APIs, and when the resource lives in the same cloud.' }
        ] },
        { t: 'h', text: 'API keys: identification, not strong authentication' },
        { t: 'p', text: "An **API key** is a long random string that identifies a *client application* (a developer, a project) to your public API. It suits simple, server-to-server access and for **attributing usage**, meaning quotas, billing and rate limits ([[rate-limiting-algorithms]]). It is a bearer secret with no built-in expiry or scope, so treat it as sensitive: generate with a CSPRNG, show it once, store only a hash server-side (like a password, but a fast hash such as SHA-256 is fine because the key already has high entropy), support multiple keys per account for rotation, allow scoping and revocation, and never embed it in a mobile app or browser JavaScript where it can be extracted. A common format puts a visible prefix (such as `sk_live_...`) so leaked keys can be found by secret scanners. Stripe-style keys are an example of the pattern. For user-specific access prefer OAuth2 tokens, with API keys as the identification layer around them." },
        { t: 'h', text: 'Passwords, MFA and passkeys in one paragraph' },
        { t: 'p', text: "Credentials are stored as slow, salted hashes (bcrypt, scrypt or Argon2id), never encrypted and never reversible; see [[security-fundamentals]] for the reasoning. Multi-factor authentication adds a second factor (TOTP app, push, hardware key). **Passkeys** (WebAuthn/FIDO2) replace passwords with a public-key credential bound to the site's origin and stored on the user's device, which makes phishing structurally hard because the private key never leaves the authenticator and is only used for the genuine domain. For most products the right move is to **buy, not build** authentication: Auth0, Okta, AWS Cognito, Firebase Auth, Clerk, or self-hosted Keycloak and Ory handle password storage, MFA, social login, breach detection and token issuance far better than a team's first attempt." }
      ]
    },
    {
      id: 'tradeoffs',
      title: 'Trade-offs and design decisions',
      blocks: [
        { t: 'table', head: ['Decision', 'Option A', 'Option B', 'How to choose'], rows: [
          ['Browser identity', 'HttpOnly session cookie (server session)', 'JWT in storage or memory', 'Prefer cookies or a backend-for-frontend for browsers: immune to token theft by XSS reading storage, and revocable.'],
          ['Access token lifetime', 'Short (5 to 15 min)', 'Long (hours or days)', 'Short, with refresh tokens. Long lifetime means long breach window and stale permissions.'],
          ['Validate tokens', 'Locally by signature (JWT)', 'Remotely via introspection endpoint (RFC 7662)', 'Local is fast and available; introspection gives instant revocation at the price of a network call. Mix: local for most, introspection for sensitive operations.'],
          ['Authorization data location', 'Claims in token (roles)', 'Looked up from a permission service', 'Coarse and stable facts in the token; changing or high-risk facts looked up fresh (cache with a short TTL, see [[distributed-cache]]).'],
          ['Auth build vs buy', 'Build in-house', 'Managed IdP or Keycloak', 'Buy unless identity is your product. Ownership of password storage is liability.']
        ] },
        { t: 'h', text: 'Revocation: the unavoidable cost of statelessness' },
        { t: 'p', text: "A signed token is valid until it expires; nobody consults a database, which is precisely why it scales. If the user logs out, is fired, or has a token stolen, you have four tools: **short lifetimes** (the main one), **refresh token revocation** (the user cannot get new access tokens), **a denylist of `jti` or user ids** checked by gateways (a small, fast, cached set, accepted as limited state), and **token introspection** for the most sensitive calls. Pick based on how much damage a few minutes of continued access can do." },
        { t: 'h', text: 'Availability of the identity provider' },
        { t: 'p', text: "The IdP is on the critical path of every login. Design so that **already-issued tokens keep working when the IdP is down** (local verification with cached JWKS keys), cache keys with sensible refresh and fallback on unknown `kid`, and protect the login endpoint from credential stuffing with [[rate-limiting-algorithms]] and bot defence. Log all authentication and authorization decisions for audit and incident response ([[observability]]). Rotate signing keys on a schedule by publishing the new key in JWKS before using it to sign, and keeping the old one until all its tokens expire." }
      ]
    },
    {
      id: 'real-world',
      title: 'Real-world systems',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Google, Microsoft, GitHub, Facebook** are OAuth2 authorization servers; 'Sign in with Google' is OIDC. Their consent screens list scopes, and users can revoke an app from account settings.",
          "**Auth0, Okta, AWS Cognito, Firebase Authentication, Microsoft Entra ID** are hosted identity providers. **Keycloak** (open source, Red Hat sponsored) and **Ory** are self-hosted options. All implement OIDC and OAuth2; enterprise ones add SAML and SCIM.",
          "**Kubernetes** authenticates users via client certificates, OIDC tokens or cloud IAM, and workloads via service account tokens; authorization is RBAC with roles and role bindings. A good concrete RBAC example.",
          "**Istio and Linkerd** provide automatic mTLS between pods, with workload identities based on SPIFFE-style IDs; policies can then allow service A to call service B's GET /orders only.",
          "**AWS IAM** is policy-based authorization (effectively ABAC with conditions on tags and context) evaluated on every API call; Stripe-style API keys identify merchants; **Google Zanzibar** powers sharing permissions across Google products and inspired OpenFGA and SpiceDB.",
          "**Passkeys** are supported by Apple, Google and Microsoft platforms and by many large consumer sites."
        ] }
      ]
    },
    {
      id: 'in-interviews',
      title: 'In interviews',
      blocks: [
        { t: 'p', text: "Auth shows up in nearly every design, usually as a box labelled 'API gateway / auth' with a sentence. Upgrade that sentence. Say how users are authenticated, what the token looks like and how it is validated, and where authorization is decided. It matters most in [[cs-payment-system]], [[cs-chat-system]], [[cs-google-docs]] (sharing permissions, ReBAC), [[cs-dropbox]] and anything multi-tenant ([[multi-tenancy]])." },
        { t: 'callout', kind: 'interview', title: 'The 30-second answer', text: "\"Users log in through an OIDC identity provider using the authorization code flow with PKCE. We get a 15-minute JWT access token and a rotating, revocable refresh token. The API gateway validates the signature against the provider's cached public keys and checks issuer, audience and expiry, so there is no database call per request, and it applies coarse scope checks and rate limits. Each service then enforces resource-level rules, such as owner checks, because only it knows the data. Services call each other with mTLS from a mesh and pass the user identity along. Revocation is bounded by the short token lifetime, plus a small denylist for emergencies.\"" },
        { t: 'h', text: 'Follow-ups to be ready for' },
        { t: 'list', ordered: false, items: [
          "**How do you log a user out everywhere with JWTs?** Revoke refresh tokens, bump a per-user token version or denylist the `jti`s, accept that access tokens live until expiry or add a gateway check.",
          "**Why PKCE for a mobile app?** Public client with no secret; the code could be intercepted by another app; PKCE binds the code to the original verifier.",
          "**JWT or session?** Sessions for browser apps with a single backend; JWT for cross-service APIs; often both, with short-lived JWTs minted from a session or refresh token.",
          "**Where do you store the token in a SPA?** Prefer a backend-for-frontend with an HttpOnly cookie; if tokens must be in the browser, keep them in memory with short lifetimes and a strict Content Security Policy.",
          "**How do microservices know who the user is?** Gateway validates and forwards a signed identity; services re-verify or trust only authenticated internal channels (mTLS), and still check authorization."
        ] }
      ]
    },
    {
      id: 'pitfalls',
      title: 'Pitfalls',
      blocks: [
        { t: 'list', ordered: false, items: [
          "**Rolling your own crypto or auth.** Use vetted libraries and managed providers. Subtle mistakes (timing comparisons, missing `aud` checks, weak randomness) are invisible until exploited.",
          "**Authentication without authorization.** 'The token is valid' is not 'this user may read this order'. Check ownership per object on the server.",
          "**Trusting data from the client.** Never accept `isAdmin: true` or `userId` from a request body. Derive identity from the verified token or session.",
          "**Long-lived, unrotated secrets.** API keys and refresh tokens that live for years and appear in logs, CI output or git history. Rotate, scope and scan for them.",
          "**Putting sensitive data in JWTs, or logging tokens.** A JWT is readable by anyone who holds it, and logs outlive intent. Redact Authorization headers.",
          "**Accepting any redirect URI or skipping `state`.** Enables code theft and CSRF on the OAuth callback.",
          "**Comparing secrets with ordinary string equality.** Use constant-time comparison for tokens, MACs and API key hashes.",
          "**Everything-admin service accounts.** One leaked internal token then owns the platform. Scope credentials per service and per action, and prefer short-lived ones ([[security-fundamentals]] on least privilege).",
          "**Returning different errors for 'user not found' and 'wrong password'.** It enables user enumeration. Use one generic message and equal timing."
        ] }
      ]
    }
  ],
  takeaways: [
    'AuthN proves who you are; AuthZ decides what you may do. Most breaches are missing or wrong authorization (IDOR, broken access control), not broken cryptography.',
    'Sessions are opaque ids with server-side state: instantly revocable. JWTs are signed self-contained claims: verifiable without a lookup, but not revocable before expiry.',
    'The standard production pattern is a short-lived JWT access token (5 to 15 minutes) plus a rotating, revocable opaque refresh token.',
    'Always verify a JWT\'s signature with an allowlisted algorithm, plus iss, aud and exp. Never trust alg from the token; reject none. A JWT is encoded, not encrypted.',
    'OAuth2 delegates limited access without sharing passwords; use authorization code with PKCE for apps with users, client credentials for machines. OIDC adds the ID token for login.',
    'RBAC is simple and auditable; ABAC and ReBAC handle fine-grained rules and sharing graphs. Always add per-object ownership checks.',
    'Enforce coarse checks at the gateway and fine checks in each service (defense in depth); authenticate service-to-service calls with mTLS or short-lived service tokens.',
    'Prefer a managed or battle-tested identity provider to building authentication yourself.'
  ],
  interviewQuestions: [
    { q: 'Design authentication for a system with a web app, a mobile app and many internal microservices.', level: 'SDE-2', hint: 'Identity provider, tokens, gateway, service identity.', answer: ['Central identity provider using OIDC; web and mobile use the authorization code flow with PKCE; user logs in only at the IdP.', 'Short-lived JWT access tokens plus rotating refresh tokens; web uses a backend-for-frontend with HttpOnly cookie.', 'Gateway validates the token (signature via cached JWKS, iss, aud, exp), rate limits and does coarse scope checks; services enforce ownership and business rules.', 'Services authenticate each other using mTLS via a mesh or client-credentials tokens and propagate the user subject.', 'Cover revocation (short TTL, refresh revoke, denylist), key rotation and IdP availability.'] },
    { q: 'What is wrong with storing a JWT in localStorage, and what are the alternatives?', level: 'SDE-2', hint: 'Think XSS and CSRF.', answer: ['Any script that runs on the page (XSS, a compromised dependency) can read localStorage and exfiltrate the token, and it works from anywhere until expiry.', 'HttpOnly cookies cannot be read by JavaScript, but are sent automatically, so they need SameSite and CSRF protection.', 'A backend-for-frontend keeps tokens server-side and gives the browser only a session cookie.', 'If tokens must live in JS, keep them in memory, short-lived, with a strict CSP and refresh through a protected cookie.', 'No option is free of risk; the choice is which attack you defend with which control.'] },
    { q: 'Walk me through the OAuth2 authorization code flow with PKCE, and why PKCE is needed.', level: 'SDE-2', hint: 'Code through the front channel, tokens through the back channel.', answer: ['Client creates a random code_verifier and sends its SHA-256 hash (code_challenge) in the /authorize redirect along with state, scope and redirect_uri.', 'User authenticates and consents at the authorization server; it redirects back with a short-lived code and the state.', 'Client calls /token with the code and the original code_verifier; the server hashes it and compares with the stored challenge before issuing tokens.', 'PKCE stops an attacker who intercepts the code (public clients have no secret) because they lack the verifier.', 'Mention state for CSRF, exact redirect_uri matching, and that implicit flow is deprecated.'] },
    { q: 'How do you implement fine-grained permissions for a document-sharing product such as Google Docs?', level: 'SDE-3', hint: 'Relationships, inheritance, check latency.', answer: ['RBAC is too coarse; permissions come from relationships: owner, editor, viewer, folder inheritance and group membership (ReBAC, as in Zanzibar).', 'Store relation tuples (object, relation, subject) and evaluate checks by graph traversal; OpenFGA or SpiceDB implement this.', 'Cache and precompute for latency, with consistency tokens so a check never uses permissions older than the content it protects, for example a just-removed viewer seeing newly added text (the "new enemy" problem).', 'Enforce on every read and write, including search results and thumbnails.', 'Audit log of grants and accesses.'] }
  ],
  quiz: [
    { q: 'An API accepts any JWT whose signature verifies against the issuer key. Users of Service B (same identity provider) obtain tokens for Service B. What attack does this allow against Service A?', options: ['None, because the signature is valid', 'Man-in-the-middle decryption of the token body', 'A brute-force attack against the signing key', 'Token replay: a token minted for Service B is accepted by Service A because Service A never checks the aud claim'], answer: 3, explain: 'A valid signature only proves the issuer minted the token, not that it was meant for this API. Without checking aud (and iss), a token for one service is accepted by another. Each resource server must verify that it is in the audience.' },
    { q: 'A user is fired at 10:00. Your system issues 60-minute JWTs with no denylist. What is the worst-case exposure, and the best low-cost mitigation?', options: ['Up to an hour of access with an existing token; mitigate with shorter lifetimes, refresh-token revocation and a small denylist for emergencies', 'Zero exposure; JWTs are revoked when the user is deleted', 'The token stops working at the next request because gateways check the database', 'Exposure is unlimited because refresh is automatic'], answer: 0, explain: 'Stateless tokens stay valid until exp. The bounded exposure is the remaining lifetime. Cut the lifetime to minutes, revoke refresh tokens so no new tokens are issued, and keep a tiny denylist by jti or user for urgent cases.' },
    { q: 'A mobile app uses the authorization code flow without PKCE. A malicious app on the same phone registers the same custom redirect scheme. What can it do?', options: ['Nothing, because the authorization server encrypts the code', 'Read the user password during login', 'Capture the code from the redirect and exchange it for tokens, since there is no verifier to prove client identity', 'Forge the ID token signature'], answer: 2, explain: 'Mobile apps are public clients with no secret. Without PKCE, whoever holds the code can redeem it. With PKCE, the attacker lacks the code_verifier that only the legitimate app generated, and the token endpoint refuses.' },
    { q: 'Which statement about a JWT payload is correct?', options: ['It is encrypted, so storing the user\'s national ID number in it is safe', 'It is only base64url-encoded and signed, so anyone with the token can read it', 'It is readable only by services that hold the signing key', 'It cannot be modified, so claims never become stale'], answer: 1, explain: 'Standard JWTs (JWS) are signed, not encrypted. The payload is readable by anyone, so sensitive data must not go in. Signing prevents tampering, but claims can still be outdated relative to the real state of the user until the token expires.' },
    { q: 'Order service endpoint GET /orders/{id} verifies the bearer token and returns the order. A security review flags it as critical. What is the likely problem?', options: ['Bearer tokens should be in the URL', 'It should use HTTP instead of HTTPS for speed', 'It does not check that the order belongs to the caller, so any authenticated user can read any order (IDOR)', 'The endpoint should return 401 for all errors'], answer: 2, explain: 'Authentication succeeded but authorization on the object is missing: broken object-level access control. The fix is a server-side check of order.user_id against the token subject (or a policy check) on every request.' },
    { q: 'You need two internal services in different clusters to call each other and want identity of the calling service proven without bearer tokens. Which is the best fit?', options: ['IP allowlisting inside the VPC', 'Mutual TLS with short-lived workload certificates (service mesh or SPIFFE)', 'A shared static API key in an environment variable', 'HTTP Basic auth with a team password'], answer: 1, explain: 'mTLS gives each side a cryptographic identity and encrypts traffic, and a mesh or SPIFFE automates rotation. IP allowlists are not identity (one compromised host inherits trust), and shared static secrets are difficult to rotate and scope.' }
  ],
  flashcards: [
    { front: 'Authentication vs authorization', back: 'AuthN verifies who the caller is (401 when missing or invalid). AuthZ decides what they may do on a given resource (403 when denied).' },
    { front: 'Session vs JWT trade-off', back: 'Sessions store state server-side and revoke instantly but need a lookup. JWTs are self-contained and verify locally but cannot be revoked before expiry without adding state.' },
    { front: 'JWT structure', back: 'header.payload.signature, each base64url. Header: alg, typ, kid. Payload: claims such as iss, sub, aud, exp, iat, scope. Signed, not encrypted.' },
    { front: 'JWT validation checklist', back: 'Verify signature with an allowlisted algorithm and the right key (via kid/JWKS), then check iss, aud, exp (and nbf) with small clock skew. Reject alg none.' },
    { front: 'What is PKCE?', back: 'Proof Key for Code Exchange: the client sends a hash of a random code_verifier with the authorize request and the verifier at token exchange, so a stolen authorization code is useless.' },
    { front: 'OAuth2 vs OIDC', back: 'OAuth2 delegates limited API access via access tokens. OIDC adds an ID token and standard claims on top, giving a login (identity) layer.' },
    { front: 'Client credentials grant', back: 'Machine-to-machine OAuth2 flow: a service authenticates as itself to get an access token with no user involved.' },
    { front: 'RBAC vs ABAC', back: 'RBAC grants permissions by role (simple, auditable, can explode in number). ABAC evaluates attributes of user, resource and context (expressive, harder to reason about).' },
    { front: 'IDOR', back: 'Insecure direct object reference: the endpoint authenticates but does not check that the caller owns the object, so changing an id exposes other users\' data.' },
    { front: 'Where to enforce authorization', back: 'Coarse checks (valid token, scopes, rate limit) at the gateway; fine-grained and ownership checks in each service. Never rely on the perimeter alone.' },
    { front: 'Refresh token rotation', back: 'Issue a new refresh token on every use and invalidate the old one. If an old token is presented again, treat it as theft and revoke the whole token family.' }
  ],
  resources: [
    { title: 'The OAuth 2.0 Authorization Framework (RFC 6749)', url: 'https://datatracker.ietf.org/doc/html/rfc6749', type: 'paper', author: 'IETF', why: 'The primary source for roles, grants and token endpoints; skim section 1 and 4.1.', free: true },
    { title: 'Proof Key for Code Exchange (RFC 7636)', url: 'https://datatracker.ietf.org/doc/html/rfc7636', type: 'paper', author: 'IETF', why: 'Short and readable; contains the worked verifier/challenge example used here.', free: true },
    { title: 'OAuth 2.0 Security Best Current Practice (RFC 9700)', url: 'https://datatracker.ietf.org/doc/html/rfc9700', type: 'paper', author: 'IETF', why: 'What current guidance says to do and avoid, including implicit flow deprecation.', free: true },
    { title: 'JSON Web Token (RFC 7519)', url: 'https://datatracker.ietf.org/doc/html/rfc7519', type: 'paper', author: 'IETF', why: 'Definition of registered claims such as iss, sub, aud, exp.', free: true },
    { title: 'OpenID Connect Core 1.0', url: 'https://openid.net/specs/openid-connect-core-1_0.html', type: 'docs', author: 'OpenID Foundation', why: 'The ID token and standard claims in full detail.', free: true },
    { title: 'Introduction to JSON Web Tokens', url: 'https://jwt.io/introduction', type: 'article', author: 'Auth0', why: 'Beginner-friendly walkthrough of header, payload and signature, plus a decoder to experiment with.', free: true },
    { title: 'OAuth 2.0 simplified and resources', url: 'https://oauth.net/2/', type: 'docs', author: 'Aaron Parecki', why: 'Index of grant types, extensions and the OAuth 2.1 work.', free: true }
  ]
});
