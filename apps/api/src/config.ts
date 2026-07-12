const port = Number(process.env.PORT ?? 3000)

export const config = {
  port,
  baseUrl: process.env.BASE_URL ?? `http://localhost:${port}`,
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET
  },
  resend: {
    apiKey: process.env.RESEND_API_KEY,
    from: process.env.EMAIL_FROM
  },
  elevenlabs: {
    apiKey: process.env.ELEVENLABS_API_KEY,
    agentId: process.env.ELEVENLABS_AGENT_ID,
    phoneNumberIds: {
      us:
        process.env.ELEVENLABS_PHONE_NUMBER_ID_US ??
        process.env.ELEVENLABS_PHONE_NUMBER_ID,
      eu:
        process.env.ELEVENLABS_PHONE_NUMBER_ID_EU ??
        process.env.ELEVENLABS_PHONE_NUMBER_ID,
      br:
        process.env.ELEVENLABS_PHONE_NUMBER_ID_BR ??
        process.env.ELEVENLABS_PHONE_NUMBER_ID,
      in:
        process.env.ELEVENLABS_PHONE_NUMBER_ID_IN ??
        process.env.ELEVENLABS_PHONE_NUMBER_ID
    },
    webhookSecret: process.env.ELEVENLABS_WEBHOOK_SECRET
  },
  twilio: {
    accountSid: process.env.TWILIO_ACCOUNT_SID,
    authToken: process.env.TWILIO_AUTH_TOKEN,
    fromNumbers: {
      us: process.env.TWILIO_FROM_NUMBER_US,
      eu: process.env.TWILIO_FROM_NUMBER_EU,
      br: process.env.TWILIO_FROM_NUMBER_BR,
      in: process.env.TWILIO_FROM_NUMBER_IN
    }
  },
  xai: {
    apiKey: process.env.XAI_API_KEY,
    sipNumber: process.env.XAI_SIP_NUMBER,
    webhookSecret: process.env.XAI_WEBHOOK_SECRET,
    sipUsername: process.env.XAI_SIP_USERNAME,
    sipPassword: process.env.XAI_SIP_PASSWORD
  }
}
