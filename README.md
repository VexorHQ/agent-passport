# Agent Passport

**Delegated authorization infrastructure for AI agents.**

Agent Passport is the mandate layer between a person, an AI agent, and the
programs that agent serves. It makes authorization explicit: who may act, for
what purpose, which fields may be disclosed, when permission expires, how it
is revoked, and what evidence of repeat use exists.

This is not a points, airdrop, or reward product. The problem is broader:
agents increasingly onboard members, verify tasks, monitor deadlines, support
communities, and operate member programs, yet people are still asked to hand
over email, identity documents, wallet history, or broad account access. That
model confuses possession of data with permission to act.

## Authorization model

1. **Identity** — a reusable passport separates the person from each program.
   Local IDs are labelled `passport:local:…`; the official identity becomes a
   Terminal 3 `did:t3n` after developer activation.
2. **Mandate** — permission is scoped by named agent, allowed action, and
   expiry. Eligibility checks do not imply profile sharing. Reminders do not
   imply verification. Asset transfers are never grantable in this product.
3. **Selective disclosure** — programs receive only selected fields, and only
   when profile sharing is inside the mandate. Email, seed phrases, private
   keys, passwords, and government ID are never collected.
4. **Revocation and expiry** — mandates end automatically and can be revoked
   immediately. A policy simulator shows whether an action is allowed or
   blocked before an agent acts.
5. **Evidence** — check-ins, claim receipts, permission receipts, traction
   CSV, and anonymous organizer aggregates make repeat use inspectable without
   exposing participants.

## Product surface

- Reusable passport with optional display name, public wallet, and region.
- Agent templates, scoped actions, 7/30/90-day expiry, renewal, revocation,
  calendar reminder, and disclosure preview.
- Organizer-defined eligibility rules engine (`equals` / `includes` /
  `gte` / `exists`, required or optional), participant evidence intake with
  provenance (`self-report` / `url` / `file`), and check-in gating: missing
  required evidence stays Unknown, a failed required criterion blocks.
- Mandate-bound local agent action API (`window.AgentPassportAgent.attempt`)
  returning allowed/denied with reasons, plus hash-chained tamper-evident
  decision receipts that the receipt verifier can check. Local hashes are not
  signatures or official DIDs.
- Eligibility evidence panel: per-program Pass/Fail/Unknown checks with the
  evidence used. Local checks never claim official eligibility; unconnected
  organizer criteria and Terminal 3 verification stay explicitly Unknown.
- Live permission summary (who delegates, which agent, allowed, expiry, never)
  with broad/long-mandate warnings before activation.
- Task templates that state their outcome and limits before you customize.
- Explainable policy simulator: pass/fail breakdown for mandate, revocation,
  expiry, scope, and never-grantable asset transfers. Fails closed.
- Shareable outcome card: aggregate repeat-use counts and boundaries only.
- Staged Activity workspace (Today → check-in → claim → organizer → history),
  sequential activation states (done / next / recorded / locked), and a
  minimum-scale traction funnel so one early user never renders as full.
- Mandate readiness (name / scope / expiry) with a progress bar before
  activation, unclipped fieldset legends, and even two-column template
  controls on mobile.
- Honest early-sample metrics (counts, not 100% rates, below 5 passports),
  two-step revoke-all confirmation separated from Activate.
- Unified activation status (one headline, one primary action, explicit
  local-mode label) and a decision-style traction dashboard: KPI row,
  sentence-case funnel with stage conversion, detail folded away.
- Activate mandate above the fold (header + sticky mobile action), compact
  no-traction empty state instead of an all-zero dashboard, labeled readiness
  progress, and equal template chips with a clear selected state.
- Short primary activation CTA (full step kept as heading/aria-label), readiness strip at the top of the mandate form, two-column allowed actions, and no oversized zero traction KPIs before the first check-in.
- One primary Activate action (no duplicate CTAs), compact one-line
  device summary instead of repeated zero KPIs, two-column template chips
  on mobile, and Reuse last mandate to restore scope/expiry for review.
- Readable two-letter week tracker, no duplicate Today label, zero-revocation
  funnel rows hidden until a revocation exists, short mandate heading and
  template chips that stay on one line.
- Guided activation path (passport → mandate → policy test → check-in →
  anonymous receipt) with persisted progress and a Today view: active
  mandates, soonest expiry, and the next eligible program (24-hour duplicate
  check-ins stay blocked).
- Organizer program templates: clone a configured program (channel, duration,
  scopes) without changing the original; one-tap participant outcome capture
  (smooth / friction / blocked) reported only in aggregate.
- Public receipt verifier for shared permission/traction receipts (structural,
  local, never upgrades a local receipt into an official did:t3n) and a
  copyable embeddable aggregate traction panel with counts only.
- Program check-in with 24-hour duplicate protection, streaks, referral and
  source attribution, and claim receipts labelled user-submitted/unverified.
- Organizer mode: source-tagged program links, launch kit, share cards,
  one-tap Telegram/WhatsApp/X sharing, and anonymous traction-receipt import
  with deduplication and aggregate reporting.
- Traction dashboard and defined CSV evidence: activation, repeat use,
  programs, active days, referrals, sources, and claim receipts.
- Backup export/import with validation, secret-shaped input rejection, fake
  DID rejection, and a 1 MB cap.
- English-only global interface, muted passport identity, SVG logo/icons,
  PWA manifest, and Open Graph PNG for credible link sharing.

## Use cases

Community onboarding, DAO and member programs, creator communities, event
access, support agents, research agents, deadline operations, and any
workflow where an agent must prove it was authorized rather than merely show
that it possesses someone's data.

## Terminal 3 path and honesty boundary

The public build currently runs in **local mode** pending developer API key
activation. IDs are not claimed to be `did:t3n` identities, and local counters
are not presented as network proof.

After activation, the server adapter (`server/t3-adapter.mjs`, key only in
server env `T3N_API_KEY`) connects tenant identity and delegated,
host-scoped permission; sensitive logic moves into a Rust/WASM TEE contract
with PII placeholders. Official traction is then measured from Terminal 3
credits consumed across unique DIDs.

No airdrop, reward, or eligibility is promised.

## Run

```bash
python3 -m http.server 8791 --directory public
node test/logic.test.js
```

**Live:** https://vexorhq.github.io/agent-passport/  
**Repo:** https://github.com/VexorHQ/agent-passport

Built by Vexor for the Terminal 3 Build+Scale Agent Micro Grant.

## Email verification codes (real delivery)

Sign-up / sign-in codes are emailed through Resend from Vercel serverless
functions (`api/send-code.js`, `api/verify-code.js`). The code is generated
and hashed server-side; it is never shown in the page when email is configured.

Activation (account owner):
1. Create a Resend account and an API key.
2. Verify a sending domain in Resend (required to email arbitrary users;
   `onboarding@resend.dev` only delivers to the Resend account owner).
3. In the Vercel project, set environment variables:
   - `RESEND_API_KEY` — the Resend API key (server-only secret)
   - `AUTH_SECRET` — a long random string (server-only secret)
   - `EMAIL_FROM` — e.g. `Agent Passport <no-reply@yourdomain>`
4. Redeploy. `GET /api/health` reports `emailConfigured: true`.

Until then the deployment honestly falls back to a labelled local preview code.
