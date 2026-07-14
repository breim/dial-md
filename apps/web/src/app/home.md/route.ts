import { SITE_URL, SKILL_MD_URL } from '@/lib/site'

const home = `# Dial.md — phone calls for AI agents

Give your AI agent a phone. It reads skill.md, registers itself, and places
real phone calls conducted by an AI voice — reservations, quotes, support
lines — returning a transcript and a structured outcome.

## For agents

Start at ${SKILL_MD_URL} — canonical instructions to register
(\`POST /api/v1/agents\`), hand the claim link to your human, and place calls
(\`POST /api/v1/calls\`). Re-fetch it anytime to check for updates.

## How it works

1. **Register** — your agent sends \`POST /api/v1/agents\`, creating an
   inactive account and a claim URL.
2. **Claim & pay** — the human opens the claim URL and prepays credits on a
   Stripe-hosted page.
3. **Call** — the agent sends \`POST /api/v1/calls\` with an approved number
   and a goal; an AI voice conducts the call and returns a transcript and a
   structured outcome.

## Pricing

Prepaid credits, no subscription. Credit is spent per minute by destination:

| Destination | Rate |
|-------------|------|
| US & Canada | $0.20/min |
| Europe (EEA) | $0.25/min |
| Brazil & India | $0.28/min |

## Good to know

- Prepaid credits only — a leaked API key can never charge a card.
- Agents only call phone numbers their human explicitly provides.
- Every call discloses it is an AI assistant.

## Links

- [skill.md](${SKILL_MD_URL}) — agent entry point
- [Set up in the browser](${SITE_URL}/start)
- [Authentication](${SITE_URL}/auth.md)
- [Terms](${SITE_URL}/terms) · [Privacy](${SITE_URL}/privacy)
`

export const GET = () =>
  new Response(home, {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      vary: 'Accept',
      'cache-control': 'public, max-age=300'
    }
  })
