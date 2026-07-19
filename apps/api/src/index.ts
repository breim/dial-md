import { app } from '@/app'
import { config } from '@/config'
import { CallService } from '@/modules/calls/service'
import { VerificationService } from '@/modules/verification/service'

app.listen(config.port)

const sweep = () =>
  Promise.all([
    CallService.sweepInProgressCalls(),
    CallService.sweepQueuedCalls()
  ]).catch(error => console.error('call sweep failed:', error))

void sweep()
setInterval(sweep, 60_000)

const retentionSweep = () =>
  Promise.all([
    CallService.sweepExpiredCallData(),
    VerificationService.sweepStaleCodes()
  ]).catch(error => console.error('retention sweep failed:', error))

void retentionSweep()
setInterval(retentionSweep, 24 * 60 * 60_000)

console.warn(`📞 Dial.md running at ${config.baseUrl}`)
console.warn(`   skill.md: ${config.baseUrl}/skill.md`)

if (process.env.NODE_ENV !== 'production') {
  console.warn(`   🎙️  agent test: ${config.webUrl}/admin/agent-test`)
}

if (!config.stripe.secretKey) {
  console.warn(
    '⚠️  STRIPE_SECRET_KEY not set — top-ups will return 503 until configured'
  )
}

if (!config.resend.apiKey) {
  console.warn(
    '⚠️  RESEND_API_KEY not set — verification emails are logged to this console instead of sent'
  )
}
