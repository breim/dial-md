import { app } from '@/app'
import { config } from '@/config'
import { CallService } from '@/modules/calls/service'

app.listen(config.port)

const sweep = () =>
  CallService.sweepInProgressCalls().catch(error =>
    console.error('call sweep failed:', error)
  )

void sweep()
setInterval(sweep, 60_000)

console.warn(`📞 CallMe Maybe running at ${config.baseUrl}`)
console.warn(`   skill.md: ${config.baseUrl}/skill.md`)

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
