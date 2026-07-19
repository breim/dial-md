# Dial.md — Setup Guide

End-to-end setup for running Dial.md locally and wiring the real
integrations (PostgreSQL, Stripe, Twilio, ElevenLabs).

Dial.md is an agent-first API: an AI agent reads `/skill.md`, registers
itself, sends its human a claim link to buy prepaid credits (Stripe), and then
spends those credits placing real phone calls conducted by a voice agent
(ElevenLabs over Twilio). This guide takes you from an empty checkout to a live
outbound call.

## Contents

1. [Architecture at a glance](#1-architecture-at-a-glance)
2. [Prerequisites](#2-prerequisites)
3. [Install & database](#3-install--database)
4. [Environment variables](#4-environment-variables)
5. [Stripe (prepaid credits)](#5-stripe-prepaid-credits)
6. [Twilio (phone number)](#6-twilio-phone-number)
7. [ElevenLabs (voice agent)](#7-elevenlabs-voice-agent)
8. [Public tunnel for webhooks](#8-public-tunnel-for-webhooks)
9. [Run & test the full flow](#9-run--test-the-full-flow)
10. [Troubleshooting](#10-troubleshooting)
11. [x.ai provider (Grok Voice over SIP)](#11-xai-provider-grok-voice-over-sip)
12. [Resend (verification emails)](#12-resend-verification-emails)

---

## 1. Architecture at a glance

```
Human: "Read https://<host>/skill.md and book a table at restaurant X"
   │
   ▼
Agent (OpenClaw / Hermes / Claude) reads skill.md
   │  POST /api/v1/agents            → { api_key, claim_url }
   ▼
Agent gives claim_url to the human
   │  Human opens it → Stripe Checkout → buys credits (e.g. 60 min)
   ▼
Agent: POST /api/v1/calls { to_number, objective, language, max_duration_minutes }
   │
   ▼
Backend: check credits → hold estimated cost (minutes x destination rate) → start provider
   │  ElevenLabs outbound-call (Twilio number) with server-built prompt
   ▼
Voice agent calls, converses, resolves
   │  Post-call webhook → transcript + structured outcome
   ▼
Backend releases hold, debits actual cost, stores outcome
   │  GET /api/v1/calls/{id} → { status, outcome, transcript, minutes_charged }
   ▼
Agent reports back to the human
```

Voice providers sit behind a `VoiceCallProvider` interface (`src/modules/calls/provider.ts`)
resolved by a capability-based registry, so ElevenLabs and x.ai are swappable
adapters. The mandatory "I am an AI assistant" disclosure is built server-side
in `src/modules/calls/prompt.ts` and cannot be removed by the client agent or
the human.

## 2. Prerequisites

- **[Bun](https://bun.sh/) 1.3+** — the only package manager and runtime.
- **PostgreSQL 14+** — locally, [Postgres.app](https://postgresapp.com/) works
  (see the socket note in [Troubleshooting](#10-troubleshooting)).
- **[Stripe CLI](https://docs.stripe.com/stripe-cli)** — `npm i -g @stripe/cli`.
- A **Twilio** account (for the phone number) and an **ElevenLabs** account
  (for the voice agent). Both are only needed for real calls; the rest of the
  system runs without them.

## 3. Install & database

```bash
bun install
cp .env.example .env
```

Create the database and apply migrations (tests use the same `DATABASE_URL`):

```bash
createdb dial_development
bun run db:migrate
```

Regenerate migrations after any change to `src/db/schema.ts`:

```bash
bun run db:generate
```

## 4. Environment variables

All configuration lives in `.env` (see `.env.example` for the template).

| Variable                                    | Required for     | Notes                                                                                    |
| ------------------------------------------- | ---------------- | ---------------------------------------------------------------------------------------- |
| `PORT`                                      | server           | Default `3000`.                                                                          |
| `BASE_URL`                                  | links & webhooks | Public URL in production; the tunnel URL when testing webhooks.                          |
| `WEB_URL`                                   | links            | Web app origin for claim links and Stripe return pages.                                  |
| `DATABASE_URL`                              | always           | `postgresql://user@localhost:5432/dial_development`.                                     |
| `DATABASE_HOST`                             | local (optional) | Overrides the URL host. Set to `/tmp` for the Postgres.app socket.                       |
| `STRIPE_SECRET_KEY`                         | payments         | Use a restricted key (`rk_…`) in production.                                             |
| `STRIPE_WEBHOOK_SECRET`                     | payments         | `whsec_…` from the CLI or dashboard webhook config.                                      |
| `STRIPE_PRICE_STARTER/…`                    | optional         | Dashboard Price IDs; falls back to inline `price_data`.                                  |
| `RESEND_API_KEY`                            | emails           | Resend API key; unset = codes are logged to the console (dev).                           |
| `EMAIL_FROM`                                | emails           | Verified sender, e.g. `Dial.md <no-reply@dial.md>`.                                      |
| `ELEVENLABS_API_KEY`                        | calls            | Agents-scoped API key.                                                                   |
| `ELEVENLABS_AGENT_ID`                       | calls            | `agent_…` of the agent you created.                                                      |
| `ELEVENLABS_PHONE_NUMBER_ID`                | calls            | Fallback `phnum_…` (internal ID, **not** the `+1…` number).                              |
| `ELEVENLABS_PHONE_NUMBER_ID_US/_EU/_BR/_IN` | calls            | Per-region caller IDs (`phnum_…`); fall back to the one above.                           |
| `ELEVENLABS_WEBHOOK_SECRET`                 | call settlement  | Signing secret of the post-call webhook.                                                 |
| `TWILIO_ACCOUNT_SID` / `TWILIO_AUTH_TOKEN`  | x.ai provider    | Twilio API credentials used to originate x.ai calls.                                     |
| `TWILIO_FROM_NUMBER`                        | x.ai provider    | Generic caller ID (E.164); region-specific numbers below override.                       |
| `TWILIO_FROM_NUMBER_US/_EU/_BR/_IN`         | x.ai provider    | Per-region caller IDs (E.164); fall back to the one above.                               |
| `XAI_API_KEY`                               | x.ai provider    | Grok Voice API key.                                                                      |
| `XAI_SIP_NUMBER`                            | x.ai provider    | Number registered at xAI as `byo_trunk` (see section 11).                                |
| `XAI_WEBHOOK_SECRET`                        | x.ai provider    | `dispatch_signing_secret` from the xAI number registration.                              |
| `XAI_SIP_USERNAME/_PASSWORD`                | optional         | Only if xAI enforces the `sip_auth` returned at registration.                            |
| `XAI_SUMMARY_MODEL`                         | optional         | Chat model grading calls and screening objectives. Default: `grok-4-fast-non-reasoning`. |

Calls stay `503` until at least one provider is fully configured for the
destination region (ElevenLabs: API key + agent + a phone-number ID; x.ai:
API key + SIP number + Twilio credentials + a from-number). Top-ups stay
`503` until `STRIPE_SECRET_KEY` is set.

## 5. Stripe (prepaid credits)

No account is needed to test — the CLI generates sandbox keys.

1. **Get keys** (sandbox):

   ```bash
   npm i -g @stripe/cli
   stripe sandbox create        # prints a test secret key (sk_test_… / rk_test_…)
   ```

   Put the secret key in `STRIPE_SECRET_KEY`.

2. **Get the webhook signing secret** and forward events to your local server:

   ```bash
   stripe listen --forward-to localhost:3000/webhooks/stripe
   ```

   It prints `whsec_…` — put it in `STRIPE_WEBHOOK_SECRET`. Keep this running
   while testing payments.

3. **Test the crediting flow** end to end:

   ```bash
   # Register an agent, note its account_id and api_key
   curl -s localhost:3000/api/v1/agents \
     -H 'content-type: application/json' \
     -d '{"name":"test","email":"you@example.com"}'

   # Simulate a paid checkout for that account ($15 of credit)
   stripe trigger checkout.session.completed \
     --override "checkout_session:client_reference_id=<ACCOUNT_ID>" \
     --override "checkout_session:metadata.credit_usd_cents=1500" \
     --override "checkout_session:metadata.pack_id=standard"

   # balance_usd should now read 15 and status "active"
   curl -s localhost:3000/api/v1/me/credits -H 'Authorization: Bearer <API_KEY>'
   ```

Crediting is idempotent per Stripe session (`stripe_session_id` unique), so
webhook retries never double-credit. `payment_method_types` is intentionally
omitted so Stripe's dynamic payment methods pick what to offer per buyer.

## 6. Twilio (phone number)

You do **not** need a Brazilian number to call Brazilian numbers. Local `+55`
numbers require a CNPJ and an Anatel regulatory bundle; for the MVP, buy a US
number and dial out internationally.

1. **Activate the account.** New accounts start as trial. Add a payment method
   under **Billing → Upgrade** (or complete email/phone verification). If the
   account shows "under review / suspended", only Twilio support can reactivate
   it — open a ticket.

2. **Buy a number.** **Phone Numbers → Manage → Buy a number**, Country =
   United States, capability = **Voice**. ~US$1.15/month.

3. **Emergency address (E911).** US voice numbers show a "$75 per emergency
   call" notice. This only triggers if someone dials 911 from the number — which
   an outbound-only app never does. Adding an emergency address on the number's
   page is **free** and removes the warning.

4. **Enable international dialing permissions.** By default Twilio blocks
   international calls. Go to **Voice → Settings → Geographic Permissions
   (Dialing)** and enable the destinations you will call — **Brazil (+55)** for
   production, plus any country you test against. Enable only what you need:
   unused regions are toll-fraud (IRSF) exposure.

5. **Get credentials.** From the Console home (**Account Info**), copy the
   **Account SID** (`AC…`, public) and **Auth Token** (click to reveal). Make
   sure they belong to the same project that owns the number. The x.ai
   provider also needs these directly: `TWILIO_ACCOUNT_SID` and
   `TWILIO_AUTH_TOKEN` in `.env`.

6. **One number per region (caller-ID routing).** Calls are rated and routed
   by destination region (US & Canada, EEA, Brazil, India), and the backend
   picks the caller ID per region. Buy one Voice-capable number per region you
   serve and put them in `TWILIO_FROM_NUMBER_US/_EU/_BR/_IN` (and, for
   ElevenLabs, import each and set `ELEVENLABS_PHONE_NUMBER_ID_US/_EU/_BR/_IN`).
   Margin warning: Twilio only applies its EEA discount when the caller ID is
   an EEA number; dialing EEA mobiles from a US number costs ~$0.18/min,
   a negative margin at the $0.25/min price. Notes per region: EEA numbers
   need an address (and sometimes a regulatory bundle); `+55` numbers require
   a CNPJ and an Anatel bundle; Indian numbers are heavily regulated and
   KYC-gated, so start with the regions you can supply.

Leave **Routing Region / Edge** at the default (`us1`). Changing it forces a
region-specific API key and breaks the standard SID/Token you give ElevenLabs.

## 7. ElevenLabs (voice agent)

1. **Create the agent.** **Agents → Create agent**. Pick a Portuguese voice, set
   **Language = pt-BR**. The dashboard system prompt can be generic — the backend
   injects the per-call objective and the mandatory AI disclosure via override.
   Copy the **Agent ID** (`agent_…`) → `ELEVENLABS_AGENT_ID`.

2. **Enable overrides (critical).** In the agent's **Security / Advanced
   (overrides)** settings, enable overrides for **System prompt**, **Language**,
   and **First message** — the backend sends all three on every call. If any of
   them is not enabled, ElevenLabs rejects the conversation initiation and the
   call connects then immediately drops: it rings, the callee answers, dead air
   — 0 seconds of conversation, no transcript, and the conversation stays stuck
   "in-progress" on the ElevenLabs side (so no post-call webhook fires either).

3. **Import the Twilio number.** **Phone Numbers → Import**, paste the number
   (`+1…`), the Twilio **Account SID** and **Auth Token**, label it, Import.
   ElevenLabs configures Twilio's voice webhooks automatically. Then assign the
   agent to the number via the "No agent" dropdown.

4. **Get the phone number ID.** This is the internal `phnum_…`, **not** the
   `+1…`. Fetch it via the API with your key:

   ```bash
   curl -s https://api.elevenlabs.io/v1/convai/phone-numbers \
     -H "xi-api-key: $ELEVENLABS_API_KEY"
   # → [{ "phone_number": "+1…", "phone_number_id": "phnum_…",
   #      "assigned_agent": { "agent_id": "agent_…" }, … }]
   ```

   Put `phone_number_id` in `ELEVENLABS_PHONE_NUMBER_ID` and confirm
   `assigned_agent.agent_id` matches `ELEVENLABS_AGENT_ID`.

5. **API key.** Profile → **API Keys** → create one with Agents scope →
   `ELEVENLABS_API_KEY`.

6. **Post-call webhook.** Two steps in the dashboard:

   1. Workspace **Settings → Webhooks → Create webhook**: URL
      `https://<BASE_URL>/webhooks/elevenlabs`, auth **HMAC**. Copy the signing
      secret (shown once) → `ELEVENLABS_WEBHOOK_SECRET` in `.env`, then restart
      the server.
   2. **Conversational AI → Settings → Post-call webhook**: select the webhook
      created above, event **transcript** (post_call_transcription).

   This webhook settles the call (releases the hold, debits actual minutes,
   stores transcript and outcome). Until both steps are done, calls never leave
   `in_progress` and held minutes are never released.

7. **Ask-supervisor tool (optional).** Add a server tool named `ask_supervisor`
   pointing at `https://<BASE_URL>/webhooks/elevenlabs/tools/ask-supervisor`.
   When the voice agent hits a question outside the objective, it calls this
   tool; the backend emits a `question` event and waits ~20s for the client
   agent to answer via `POST /api/v1/calls/{id}/answers`.

## 8. Public tunnel for webhooks

ElevenLabs and Stripe cannot reach `localhost`. For local webhook testing,
expose the server with a tunnel and use that URL as `BASE_URL` and as the
webhook base in both dashboards:

```bash
ngrok http 3000
# or
cloudflared tunnel --url http://localhost:3000
```

The Stripe CLI (`stripe listen`) does not need a tunnel — it forwards directly.
Only ElevenLabs webhooks need the public URL.

## 9. Run & test the full flow

```bash
bun run dev        # http://localhost:3000
bun test           # 34 tests, runs against DATABASE_URL
bun run lint       # ESLint (flat config + @stylistic)
bun run typecheck  # strict TypeScript, @/* aliases
```

Agent-side flow (what an agent does after reading `skill.md`):

```bash
# 1. Register
curl -s localhost:3000/api/v1/agents \
  -H 'content-type: application/json' -d '{"name":"my-agent"}'
# → { api_key, claim_url }

# 2. Check balance (top up via claim_url in a browser, or POST /topups)
curl -s localhost:3000/api/v1/me/credits -H 'Authorization: Bearer <API_KEY>'

# 3. Place a call (needs balance ≥ max_duration_minutes)
curl -s localhost:3000/api/v1/calls \
  -H 'Authorization: Bearer <API_KEY>' -H 'content-type: application/json' \
  -d '{
    "to_number": "+5511999990000",
    "objective": "Book a table for 2 today at 8pm under the name Henrique",
    "language": "pt-BR",
    "max_duration_minutes": 5
  }'
# → { call_id, status: "in_progress", … }

# 4. Follow the call
curl -s localhost:3000/api/v1/calls/<CALL_ID> -H 'Authorization: Bearer <API_KEY>'
curl -s "localhost:3000/api/v1/calls/<CALL_ID>/events?since=0" -H 'Authorization: Bearer <API_KEY>'
```

`to_number` must be full E.164 (`+55…` for Brazil). Because the Twilio number is
`+1`, calling a Brazilian number is a US→BR international call — make sure Brazil
is enabled in Twilio geo-permissions.

## 10. Troubleshooting

**`503` on `POST /api/v1/calls`** — one of `ELEVENLABS_API_KEY`,
`ELEVENLABS_AGENT_ID`, `ELEVENLABS_PHONE_NUMBER_ID` is unset, so no provider is
registered. Restart the server after editing `.env`.

**`402` on `POST /api/v1/calls`** — balance is below `max_duration_minutes`.
Top up first.

**Twilio: "Account not authorized to call +XX…"** — enable that country under
**Voice → Settings → Geographic Permissions (Dialing)**.

**Twilio: "Account not active"** — trial not upgraded (add a payment method), or
verification incomplete, or the account is under review (open a support ticket).

**Postgres.app: `rejected "trust" authentication` / "did not allow bun to
connect without a password"** — Postgres.app gates passwordless TCP behind a GUI
permission dialog that background processes cannot answer. Connect over the Unix
socket instead: keep `DATABASE_URL` as the TCP URL and set `DATABASE_HOST=/tmp`
(peer auth over the socket skips the dialog). Production leaves `DATABASE_HOST`
empty.

**Call rings, is answered, then immediately drops (0 seconds, no audio, call
stuck `in_progress`)** — one of the overrides the backend sends (**System
prompt**, **Language**, **First message**) is not enabled on the ElevenLabs
agent, so conversation initiation is rejected (step 7.2). The call also never
settles, because ElevenLabs never fires the post-call webhook for it.

**Call happens but credits settle slowly** — settlement is driven by the
post-call webhook (arrives in seconds) with a polling fallback: the server
reconciles `in_progress` calls against the provider's status API whenever the
agent polls the call, plus a 60s background sweeper. Calls therefore complete
within ~1 minute even if the webhook is missing or unreachable. Calls that
never settle are auto-failed (hold released) 10 minutes past
`max_duration_minutes`. If settlement takes longer than that, check that the
server can reach the ElevenLabs API.

**`phone_number_id` confusion** — the ElevenLabs env value is the `phnum_…`
internal ID, not the Twilio `+1…` number. List it via the API (step 7.4).

## 11. x.ai provider (Grok Voice over SIP)

xAI exposes no outbound-call API: its SIP support is inbound-only. The
backend therefore uses Twilio to originate both legs: a PSTN call to the
human, bridged via `<Dial><Sip>` into `sip.voice.x.ai`. When the bridge
connects, xAI fires a `realtime.call.incoming` webhook and the backend
attaches the realtime WebSocket with the per-call prompt.

1. **Get API access.** Create an API key at console.x.ai → `XAI_API_KEY`.
   Grok Voice is in beta (100 concurrent sessions per team, 120-minute
   session cap); confirm your account has Voice Agent + phone-number access.

2. **Register a number as a BYO trunk.** Pick one of your Twilio numbers
   (any region) and register it at xAI:

   ```bash
   curl -s -X POST https://api.x.ai/v2/phone-numbers \
     -H "Authorization: Bearer $XAI_API_KEY" \
     -H "Content-Type: application/json" \
     -d '{"phone_number": "+1…", "origin": "byo_trunk",
          "webhook": {"url": "https://<BASE_URL>/webhooks/xai"}}'
   ```

   From the response, save the number into `XAI_SIP_NUMBER` and the
   `dispatch_signing_secret` (shown once) into `XAI_WEBHOOK_SECRET`. If the
   response includes enforced `sip_auth` credentials, set
   `XAI_SIP_USERNAME`/`XAI_SIP_PASSWORD`.

3. **Optional: Elastic SIP trunk.** For inbound support later, create a
   Twilio Elastic SIP trunk with origination URI
   `sip:<number>@sip.voice.x.ai;transport=tls`. Outbound calls do not need
   it: the backend sends TwiML directly through the Programmable Voice API.

4. **Set the Twilio vars.** `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, and
   one `TWILIO_FROM_NUMBER_*` per region you serve (section 6.6).

5. **Validate with one real call before relying on it.** Two behaviors are
   not confirmable from public docs: whether xAI accepts INVITEs arriving
   via Twilio's `<Dial><Sip>` for a `byo_trunk` number, and whether the
   `x-dialmd-call-id` SIP header is echoed back in the webhook payload
   (without it the backend falls back to matching the single pending call).
   Place a 1-minute-capped call to your own phone and check: the webhook
   fires (server logs), the agent speaks with the AI disclosure, the call
   hangs up at the cap, and reconciliation settles it with `cost_usd` set.

## 12. Resend (verification emails)

Registration requires the human's email and sends a 6-digit verification
code; payments stay blocked until it is confirmed. Key rotation and no-key
recovery also confirm via emailed codes.

1. **Dev mode needs nothing.** With `RESEND_API_KEY` unset, every email is
   logged to the server console instead of sent; read the code from the
   `email transport not configured` log line.

2. **Real sends.** Create an API key at resend.com, put it in
   `RESEND_API_KEY`. Verify your sending domain (Resend dashboard →
   Domains → Add domain → add the DKIM/SPF DNS records it shows). Set
   `EMAIL_FROM` to a sender on that domain, e.g.
   `Dial.md <no-reply@dial.md>`.

3. **Flow check** (also works in dev mode):

   ```bash
   # Register with an email; the code is emailed (or logged)
   curl -s localhost:3000/api/v1/agents -H 'content-type: application/json' \
     -d '{"name":"probe","email":"you@example.com"}'

   # Payments are blocked until verified
   curl -s -X POST localhost:3000/api/v1/topups -H "Authorization: Bearer <API_KEY>" \
     -H 'content-type: application/json' -d '{"pack":"starter"}'   # → 403

   # Confirm the code (or enter it on the claim page)
   curl -s -X POST localhost:3000/api/v1/me/email/verify \
     -H "Authorization: Bearer <API_KEY>" \
     -H 'content-type: application/json' -d '{"code":"123456"}'    # → { verified: true }
   ```

Rotation and recovery follow the same pattern: `POST /api/v1/me/api-key/rotate`
then `/rotate/confirm` with the emailed code, and `POST /api/v1/recovery` +
`/recovery/confirm` (email + code + account_id) when the key is lost.
