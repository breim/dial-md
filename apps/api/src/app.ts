import { cors } from '@elysiajs/cors'
import { Elysia } from 'elysia'

import { config } from '@/config'
import { accountRoutes } from '@/modules/accounts'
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

const landing = `<!doctype html><html lang="en"><head><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Dial.md — phone calls for AI agents</title>
<style>
  body{font-family:system-ui,sans-serif;max-width:640px;margin:4rem auto;padding:0 1rem;line-height:1.7;color:#1a1a1a}
  code{background:#f3f3f3;border-radius:6px;padding:.15rem .45rem}
  .step{margin:.4rem 0}
</style></head><body>
<h1>📞 Dial.md</h1>
<p><strong>Your AI agent makes real phone calls for you</strong> — reservations,
price checks, getting things solved. Prepaid credits, no subscription.</p>
<h2>Set it up in your browser 🤙</h2>
<div class="step">1. <a href="/start">Create your agent's account</a> — you keep the api key</div>
<div class="step">2. Buy prepaid credit via Stripe</div>
<div class="step">3. Paste the ready-made prompt to your agent and ask for a call</div>
<h2>Or send your agent</h2>
<p>If your agent runs commands (Claude Code, OpenClaw…), send it:</p>
<p><code>I want you to make phone calls for me. Read ${config.baseUrl}/skill.md,
set us up on Dial.md and send me back the activation link.</code></p>
</body></html>`

const skillMd = (
  await Bun.file(new URL('../public/skill.md', import.meta.url)).text()
).replaceAll('{{API_ORIGIN}}', config.baseUrl)

export const app = new Elysia()
  .use(cors())
  .get(
    '/',
    () =>
      new Response(landing, {
        headers: { 'content-type': 'text/html; charset=utf-8' }
      })
  )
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
