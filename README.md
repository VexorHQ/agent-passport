# Agent Passport

Delegated, privacy-preserving permission for AI agents — built for Indonesian
free-mint / airdrop communities, designed on the Terminal 3 Developer Platform.

**Problem.** Community members are asked to hand agents and campaigns their
email, wallet history and identity documents just to check a task or a claim.
That is backwards: the agent should prove it is allowed to act, without the
person exposing private data.

**What it does**
1. **Passport** — create a reusable agent passport on your device. Optional
   display name and public wallet only. Seed phrases, private keys, passwords
   and ID documents are never asked for, and seed-like input is rejected.
2. **Scoped grant** — allow an agent specific actions only (eligibility check,
   task verification, claim reminders, selected profile fields), with an
   expiry date and one-tap revocation.
3. **Disclosure preview** — see exactly what a campaign receives, and what is
   never shared, before anything happens.
4. **Reuse / check-in** — the same passport checks in to campaigns; repeat use
   is the traction signal, not one-off signups.
5. **Traction dashboard** — visits → passports → grants → check-ins funnel with
   CSV export, so adoption claims are auditable.
6. **Referral + passport card** — invite link with `?ref=AP-XXXXXX` code,
   downloadable PNG passport card, copy ID/invite. Referral visits are counted
   in the funnel; duplicate check-ins within 24h are blocked so traction
   stays real usage, not spam.
7. **Agent templates + campaign quick-picks** — one-tap presets, next-step
   strip, grant countdown/renew, backup import (validated, 1 MB cap).
8. **Expiry reminder + activation metrics** — warning strip when a grant
   expires within 7 days, downloadable calendar `.ics` reminder, funnel now
   reports campaigns / active days / referral visits / activation % / minutes
   to first check-in (CSV too). `?demo=1` opens a labelled synthetic demo
   (prefilled sample, no passport auto-created, never counted as a user).
9. **Share kit** — ready-to-post X and Telegram copy (tagging @terminal3io),
   with an explicit no-reward-promise disclaimer.
10. **Public event page + bilingual share cards (v1.4.0)** — event deep links
    open with an event banner and prefilled campaign; organizers pick a
    distribution channel for source attribution, share via the device share
    sheet, and download a bilingual event PNG card. Open Graph/Twitter meta
    and a PWA manifest make links present as an app, not a bare page.
    Check-in now enforces grant scope (eligibility/task-verify), demo visits
    never enter the traction funnel, private-key-shaped wallet input and
    imported fake `did:t3n` IDs are rejected, and check-in streaks reward
    repeat use.

11. **Launch kit + traction evidence (v1.5.0)** — organizers download a
    ready launch kit (announcement, X post, checklist, source-tagged link);
    the funnel export is now a defined traction-evidence CSV (date range,
    conversion rates, metric definitions, local-only scope), and the
    dashboard shows a referral conversion view with its cross-device caveat.

12. **Muted passport identity + claim receipts (v1.6.0)** — redesigned as a
    paper passport booklet (cream, ink, one vermilion stamp accent; no
    gradients/glass), distinct from other builds. Users can save a public
    claim link/tx reference as a clearly-labelled unverified receipt;
    disclosure now respects the profile-share grant scope.

**Honesty / status**
- Current build runs in **local mode**: passport IDs are labelled
  `passport:local:…` and are *not* claimed to be `did:t3n` identities.
- Terminal 3 activation: claim a developer API key (self-serve, docs:
  `developers/adk/get-started/prerequisites/request-test-tokens`), store it only
  as server env `T3N_API_KEY`, then enable `server/t3-adapter.mjs`
  (`resolveTrustAnchor` + `T3nClient.authenticate()` returns the tenant DID).
  Sensitive logic then moves into a Rust/WASM TEE contract with delegated,
  host-scoped agent permission and `{{profile.field}}` PII placeholders.
- No airdrop or reward is promised. This is a permission and privacy tool.

**Run**
```bash
python3 -m http.server 8791 --directory public
node test/logic.test.js   # 23/23
```

**Traction plan (grant criteria: traction 80%, visibility 20%)**
See `../JUDGING.md` and `TRACTION.md`. Targets are reported as actuals, even
if lower; test identities are never counted as users.

**Live:** https://vexorhq.github.io/agent-passport/  
**Repo:** https://github.com/VexorHQ/agent-passport

Built by Vexor for the Terminal 3 Build+Scale Agent Micro Grant.
