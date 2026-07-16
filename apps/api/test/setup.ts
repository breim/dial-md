// Tests must never register real voice providers: with live credentials in
// .env the registry would pick them over the mock and place real phone calls.
delete process.env.ELEVENLABS_API_KEY
delete process.env.XAI_API_KEY
delete process.env.TWILIO_ACCOUNT_SID
delete process.env.TWILIO_AUTH_TOKEN

// Same hazard for email: registering an agent issues a verification code and
// sends it. config snapshots the key at import, so clearing it here (before any
// test loads config) keeps sendEmail from hitting Resend with real OTPs.
delete process.env.RESEND_API_KEY
