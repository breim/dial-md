# 📞 CallMe Maybe

Phone calls as a service for AI agents. An agent reads [`/skill.md`](public/skill.md),
registers itself, sends its human a claim link, the human buys prepaid credits
(Stripe Checkout — Pix or card), and the agent spends those credits making real
phone calls conducted by a voice agent.

## Status

- ✅ **Payments core**: agent registration, api_key auth, prepaid credit
  ledger, Stripe Checkout top-ups, webhook crediting, claim page, skill.md
- ✅ **Calls module**: `VoiceCallProvider` abstraction with capability-based
  routing (ElevenLabs adapter; x.ai placeholder), credit hold/settle, call
  events, mid-call steering API, ask-supervisor tool webhook, mandatory AI
  disclosure baked into the server-side prompt
- 🔜 Live mid-call transcript streaming (requires the self-hosted Twilio
  media bridge; the native ElevenLabs integration only reports post-call)
- 🔜 x.ai provider implementation (SIP trunking)
- 🔜 Phase 2: Stripe Machine Payments Protocol (pay-per-call without an account)

## Stack

Bun + ElysiaJS + Drizzle ORM + PostgreSQL + Stripe Checkout Sessions.

## API

| Method | Path                                        | Auth   | Description                                    |
| ------ | ------------------------------------------- | ------ | ---------------------------------------------- |
| POST   | `/api/v1/agents`                            | —      | Register an agent → `api_key` + `claim_url`    |
| GET    | `/api/v1/me/credits`                        | Bearer | Balance, account status, available packs       |
| POST   | `/api/v1/topups`                            | Bearer | Create a top-up → Stripe `checkout_url`        |
| POST   | `/api/v1/calls`                             | Bearer | Start a call (402 if balance < hold)           |
| GET    | `/api/v1/calls/:id`                         | Bearer | Status, outcome, transcript, minutes charged   |
| GET    | `/api/v1/calls/:id/events`                  | Bearer | Event stream cursor (`?since=<seq>`)           |
| POST   | `/api/v1/calls/:id/steer`                   | Bearer | Mid-call guidance (409 if unsupported/ended)   |
| POST   | `/api/v1/calls/:id/answers`                 | Bearer | Answer a `question` event from the voice agent |
| POST   | `/webhooks/stripe`                          | Stripe | Credits the ledger (signature-verified)        |
| POST   | `/webhooks/elevenlabs`                      | HMAC   | Post-call settle: release hold, debit actual   |
| POST   | `/webhooks/elevenlabs/tools/ask-supervisor` | —      | Server tool: relays questions to the agent     |
| GET    | `/claim/:token`                             | —      | Human-facing claim/checkout page               |
| GET    | `/skill.md`                                 | —      | Agent onboarding instructions                  |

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
createdb callme_maybe_development
bun run db:migrate
```

Stripe keys (no account needed for testing):

```bash
npm i -g @stripe/cli
stripe sandbox create           # prints sandbox API keys
stripe listen --forward-to localhost:3000/webhooks/stripe   # prints STRIPE_WEBHOOK_SECRET
```

Run:

```bash
bun run dev
bun test
```

## Development

- `bun run lint` / `bun run format` — ESLint (flat config + @stylistic) and Prettier
- `bun run typecheck` — strict TypeScript, `@/*` path aliases into `src/`
- `bun run db:generate` — regenerate Drizzle migrations after schema changes
- Husky pre-commit runs lint-staged + typecheck; commit messages follow
  [Conventional Commits](https://www.conventionalcommits.org/) (commitlint)

## Try the agent flow

```bash
# 1. Register (what an agent does after reading skill.md)
curl -s localhost:3000/api/v1/agents \
  -H 'content-type: application/json' \
  -d '{"name":"my-agent"}'
# → { api_key, claim_url, ... }

# 2. Check credits
curl -s localhost:3000/api/v1/me/credits -H 'Authorization: Bearer <api_key>'

# 3. Create a top-up (or open claim_url in a browser)
curl -s localhost:3000/api/v1/topups \
  -H 'Authorization: Bearer <api_key>' -H 'content-type: application/json' \
  -d '{"pack":"starter"}'
# → { checkout_url } — pay with card 4242 4242 4242 4242 in sandbox

# 4. Webhook credits the ledger; balance updates
```

## Design notes

- **Immutable ledger**: balance is always `SUM(topup + release − hold − debit)`.
  `hold`/`release`/`debit` are reserved for the calls module (reserve estimated
  minutes at call start, settle actual on the post-call webhook).
- **Idempotent crediting**: `onConflictDoNothing` on the unique
  `stripe_session_id` makes webhook retries safe.
- **api_key stored as SHA-256 hash**; the plain key is returned exactly once.
- **No `payment_method_types`** on Checkout Sessions: Stripe's dynamic payment
  methods shows Pix automatically for Brazilian buyers.
- Credit packs live in `src/modules/credits/packs.ts`; point them at dashboard
  Prices via `STRIPE_PRICE_*` envs for per-pack reporting.
