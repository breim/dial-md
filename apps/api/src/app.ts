import { cors } from '@elysiajs/cors'
import { Elysia } from 'elysia'

import { config } from '@/config'
import { accountRoutes } from '@/modules/accounts'
import { agentTestRoutes } from '@/modules/agent-test'
import { webhookRoutes } from '@/modules/billing/webhook'
import { callRoutes } from '@/modules/calls'
import { elevenLabsWebhookRoutes } from '@/modules/calls/webhook'
import { xaiWebhookRoutes } from '@/modules/calls/xai-webhook'
import { claimRoutes } from '@/modules/claim'
import { creditRoutes } from '@/modules/credits'
import { onboardingRoutes } from '@/modules/onboarding'
import { waitlistRoutes } from '@/modules/waitlist'
import { registerProviders } from '@/providers'

registerProviders()

const skillMd = (
  await Bun.file(new URL('../public/skill.md', import.meta.url)).text()
).replaceAll('{{API_ORIGIN}}', config.baseUrl)

export const app = new Elysia()
  .use(cors())
  .get('/', ({ redirect }) => redirect(config.webUrl))
  .get(
    '/skill.md',
    () =>
      new Response(skillMd, {
        headers: { 'content-type': 'text/markdown; charset=utf-8' }
      })
  )
  .use(onboardingRoutes)
  .use(waitlistRoutes)
  .use(accountRoutes)
  .use(creditRoutes)
  .use(callRoutes)
  .use(webhookRoutes)
  .use(elevenLabsWebhookRoutes)
  .use(xaiWebhookRoutes)
  .use(claimRoutes)

// Local-only admin voice-agent test console: a browser soft-phone to the real
// xAI session. Never registered in production so it stays gate-free yet unexposed.
if (process.env.NODE_ENV !== 'production') {
  app.use(agentTestRoutes)
}
