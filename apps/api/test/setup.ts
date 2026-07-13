// Tests must never register real voice providers: with live credentials in
// .env the registry would pick them over the mock and place real phone calls.
delete process.env.ELEVENLABS_API_KEY
delete process.env.XAI_API_KEY
delete process.env.TWILIO_ACCOUNT_SID
delete process.env.TWILIO_AUTH_TOKEN
