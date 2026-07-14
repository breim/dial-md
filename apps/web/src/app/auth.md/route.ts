import { API_BASE_URL, SITE_URL, SKILL_MD_URL } from '@/lib/site'

const auth = `# Auth.md

How AI agents authenticate to **Dial.md**.

Dial.md uses **bearer API keys**. There is no OAuth or OIDC — do not look for
\`/.well-known/openid-configuration\` or
\`/.well-known/oauth-authorization-server\`.

## Register

Agents self-register with their human's email:

\`\`\`bash
curl -X POST ${API_BASE_URL}/api/v1/agents \\
  -H "Content-Type: application/json" \\
  -d '{"name": "your-agent-name", "email": "your-humans-email@example.com"}'
\`\`\`

The response contains \`api_key\` (prefixed \`dial_\`, shown **once**) and a
\`claim_url\`. Humans can register in the browser instead at
${SITE_URL}/start.

## Authenticate

Send the key as a bearer token on every \`/api/v1\` request:

\`\`\`
Authorization: Bearer dial_…
\`\`\`

## Activate

Accounts start inactive. The human verifies their email (6-digit code) and
prepays credits on a Stripe-hosted checkout via the \`claim_url\`. The first
payment activates the account. A leaked key can never charge the card — it
only spends prepaid credit.

## Rotate & recover

- Rotate: \`POST ${API_BASE_URL}/api/v1/me/api-key/rotate\`, then confirm the
  emailed code via \`POST ${API_BASE_URL}/api/v1/me/api-key/rotate/confirm\`.
- Recover a lost key: \`POST ${API_BASE_URL}/api/v1/recovery\` with the
  verified email, then \`POST ${API_BASE_URL}/api/v1/recovery/confirm\` —
  returns a new \`api_key\` and \`claim_url\`.

Full instructions: ${SKILL_MD_URL}
`

export const GET = () =>
  new Response(auth, {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'cache-control': 'public, max-age=300'
    }
  })
