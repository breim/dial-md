import { app } from '@/app'
import { config } from '@/config'
import { CallService } from '@/modules/calls/service'
import { VerificationService } from '@/modules/verification/service'

// Screening and webhook signatures both degrade to "allow" when unconfigured,
// which is fine locally and unacceptable in production: a phone service that
// dials unscreened, or settles calls for anyone who posts to it, is worse off
// running than down. Checked before listen so the failure lands at deploy
// time rather than on the first call. The ElevenLabs secret is only required
// when that provider is actually configured.
const unguarded = [
  config.xai.apiKey ? null : 'XAI_API_KEY — objective and answer screening',
  config.elevenlabs.apiKey && !config.elevenlabs.webhookSecret
    ? 'ELEVENLABS_WEBHOOK_SECRET — settlement and supervisor webhook signatures'
    : null
].filter((entry): entry is string => entry !== null)

if (unguarded.length > 0) {
  if (process.env.NODE_ENV === 'production') {
    throw new Error(
      `Refusing to start unguarded in production. Missing: ${unguarded.join('; ')}`
    )
  }

  console.warn(
    `⚠️  guard disabled outside production — unset: ${unguarded.join('; ')}`
  )
}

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
