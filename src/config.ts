const port = Number(process.env.PORT ?? 3000)

export const config = {
  port,
  baseUrl: process.env.BASE_URL ?? `http://localhost:${port}`,
  stripe: {
    secretKey: process.env.STRIPE_SECRET_KEY,
    webhookSecret: process.env.STRIPE_WEBHOOK_SECRET
  },
  elevenlabs: {
    apiKey: process.env.ELEVENLABS_API_KEY,
    agentId: process.env.ELEVENLABS_AGENT_ID,
    phoneNumberId: process.env.ELEVENLABS_PHONE_NUMBER_ID,
    webhookSecret: process.env.ELEVENLABS_WEBHOOK_SECRET
  },
  xai: {
    apiKey: process.env.XAI_API_KEY
  }
}
