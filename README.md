# 📞 Dial.md

Phone calls as a service for AI agents. An agent reads [`/skill.md`](apps/api/public/skill.md),
registers itself, sends its human a claim link, the human buys prepaid credits
(Stripe Checkout), and the agent spends those credits making real
phone calls conducted by a voice agent.

## Status

- ✅ **Payments core**: agent registration, api_key auth, prepaid credit
  ledger, Stripe Checkout top-ups, webhook crediting, claim page, skill.md
- ✅ **Calls module**: `VoiceCallProvider` abstraction with capability-based
  routing (ElevenLabs adapter; x.ai placeholder), credit hold/settle, call
  events, ask-supervisor tool webhook, mandatory AI disclosure baked into
  the server-side prompt
- ✅ **Abuse and spend limits**: 3 concurrent calls, 10/day to one number and
  30/hour per account, counted under an account row lock so the balance check
  cannot be raced; duration capped at the carrier and at the debit
- ✅ **Disclosure integrity**: the objective and context are fenced as data
  with the server holding the last word, and screened before dialling so an
  objective cannot instruct the agent to pose as a human
- ✅ **Per-destination USD pricing**: credits are USD, calls are rated by the
  destination region (US & Canada $0.20/min, EEA $0.25, Brazil & India $0.28,
  everything else blocked), caller ID picked per region
- ✅ **x.ai provider**: Grok Voice via Twilio-originated SIP bridging
  (needs live validation against a real trunk before launch)
- ✅ **Email verification & key recovery**: required email at registration,
  emailed 6-digit codes via Resend, payments gated on verification, key
  rotation and no-key recovery confirmed by email
- 🔜 Live mid-call transcript streaming (requires the self-hosted Twilio
  media bridge; the native ElevenLabs integration only reports post-call)
- 🔜 Phase 2: Stripe Machine Payments Protocol (pay-per-call without an account)

## Stack

Turborepo monorepo (Bun workspaces):

- `apps/api` — ElysiaJS + Drizzle ORM + PostgreSQL + Stripe Checkout Sessions (port 3001)
- `apps/web` — Next.js landing page (port 3000)

Drizzle migrations (`drizzle/`, `drizzle.config.ts`) and `.env` live at the repo root.

## API

| Method | Path                                        | Auth   | Description                                                        |
| ------ | ------------------------------------------- | ------ | ------------------------------------------------------------------ |
| POST   | `/api/v1/agents`                            | —      | Register an agent (email required) → `api_key` + `claim_url`       |
| POST   | `/api/v1/me/email`                          | Bearer | Set/change unverified email, (re)send the code                     |
| POST   | `/api/v1/me/email/verify`                   | Bearer | Confirm the emailed 6-digit code                                   |
| POST   | `/api/v1/me/api-key/rotate`                 | Bearer | Email a key-rotation code                                          |
| POST   | `/api/v1/me/api-key/rotate/confirm`         | Bearer | Confirm the code → new `api_key`, old one dies                     |
| POST   | `/api/v1/recovery`                          | —      | Lost key: email a recovery code (always 202)                       |
| POST   | `/api/v1/recovery/confirm`                  | —      | email + code + account_id → new `api_key`                          |
| GET    | `/api/v1/me/credits`                        | Bearer | Balance, status, email verification, packs                         |
| POST   | `/api/v1/topups`                            | Bearer | Create a top-up → Stripe `checkout_url` (403 until email verified) |
| POST   | `/api/v1/calls`                             | Bearer | Start a call (402 if balance < hold)                               |
| GET    | `/api/v1/calls/:id`                         | Bearer | Status, outcome, transcript, minutes charged                       |
| GET    | `/api/v1/calls/:id/events`                  | Bearer | Event stream cursor (`?since=<seq>`)                               |
| POST   | `/api/v1/calls/:id/answers`                 | Bearer | Answer a `question` event from the voice agent                     |
| POST   | `/webhooks/stripe`                          | Stripe | Credits the ledger (signature-verified)                            |
| POST   | `/webhooks/elevenlabs`                      | HMAC   | Post-call settle: release hold, debit actual                       |
| POST   | `/webhooks/elevenlabs/tools/ask-supervisor` | —      | Server tool: relays questions to the agent                         |
| POST   | `/claim/:token/verify-email`                | —      | Human enters the emailed code on the claim page                    |
| GET    | `/claim/:token`                             | —      | Human-facing claim/checkout page                                   |
| GET    | `/skill.md`                                 | —      | Agent onboarding instructions                                      |

## Setup

For the full walkthrough — including Twilio, ElevenLabs, webhooks, and every
gotcha — see [docs/SETUP.md](docs/SETUP.md). Quick start:

```bash
bun install
cp .env.example .env
```

Point `DATABASE_URL` at your PostgreSQL server, create the database and apply
migrations (tests use the same `DATABASE_URL`):

```bash
createdb dial_development
bun run db:migrate
```

Stripe keys (no account needed for testing):

```bash
npm i -g @stripe/cli
stripe sandbox create           # prints sandbox API keys
stripe listen --forward-to localhost:3001/webhooks/stripe   # prints STRIPE_WEBHOOK_SECRET
```

Run:

```bash
bun run dev                 # web (:3000) + api (:3001) via turbo
bun run dev --filter=api    # api only
bun run test                # api test suite (loads root .env)
```

## Development

- `bun run lint` / `bun run format` — ESLint (flat config + @stylistic) and Prettier
- `bun run typecheck` — strict TypeScript per app via turbo, `@/*` path aliases into each app's `src/`
- `bun run db:generate` — regenerate Drizzle migrations after schema changes (run from root)
- Husky pre-commit runs lint-staged + typecheck; commit messages follow
  [Conventional Commits](https://www.conventionalcommits.org/) (commitlint)

## Try the agent flow

```bash
# 1. Register (what an agent does after reading skill.md)
curl -s localhost:3001/api/v1/agents \
  -H 'content-type: application/json' \
  -d '{"name":"my-agent","email":"you@example.com"}'
# → { api_key, claim_url, ... } — a 6-digit code is emailed (or logged
#   to the server console when RESEND_API_KEY is unset)

# 2. Verify the email (payments stay 403 until this)
curl -s localhost:3001/api/v1/me/email/verify \
  -H 'Authorization: Bearer <api_key>' -H 'content-type: application/json' \
  -d '{"code":"123456"}'

# 3. Check credits
curl -s localhost:3001/api/v1/me/credits -H 'Authorization: Bearer <api_key>'

# 4. Create a top-up (or open claim_url in a browser)
curl -s localhost:3001/api/v1/topups \
  -H 'Authorization: Bearer <api_key>' -H 'content-type: application/json' \
  -d '{"pack":"starter"}'
# → { checkout_url } — pay with card 4242 4242 4242 4242 in sandbox

# 5. Webhook credits the ledger; balance updates
```

## Design notes

- **Immutable ledger**: balance is always
  `SUM(topup + release − hold − debit − clawback)`, in USD cents.
  `hold`/`release`/`debit` are reserved for the calls module (reserve the
  estimated cost at call start, settle actual on the post-call webhook);
  `clawback` reverses a refunded or disputed payment and may take the balance
  negative, because credit already spent on a reversed payment is a real debt.
- **Idempotent crediting**: `onConflictDoNothing` on the unique
  `stripe_session_id` makes webhook retries safe. Reversals key on the unique
  `stripe_event_id` instead, since the session id belongs to the topup row
  being reversed.
- **Serialized spending**: `POST /calls` locks the account row before reading
  the balance, so concurrent calls cannot each pass the same check. The
  per-account caps are counted inside that transaction, which keeps them exact
  across instances — unlike the in-memory `rateLimit` macro, which is
  process-local and only guards the email endpoints.
- **Duration is capped twice**: `TimeLimit` on the Twilio leg survives a
  redeploy that the in-process timer would not, and settlement never debits
  more minutes than the hold reserved. ElevenLabs takes no per-call override,
  so its cap is an agent setting in their dashboard.
- **api_key stored as SHA-256 hash**; the plain key is returned exactly once.
- **No `payment_method_types`** on Checkout Sessions: Stripe's dynamic payment
  methods picks what to offer per buyer.
- Credit packs live in `apps/api/src/modules/credits/packs.ts`; point them at dashboard
  Prices via `STRIPE_PRICE_*` envs for per-pack reporting.
