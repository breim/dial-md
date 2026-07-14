export const API_BASE_URL =
  process.env.BASE_URL ||
  (process.env.NODE_ENV === 'production'
    ? 'https://dial.md'
    : 'http://localhost:3001')

export const SITE_URL =
  process.env.NODE_ENV === 'production'
    ? 'https://dial.md'
    : 'http://localhost:3000'

export const SKILL_MD_URL = `${SITE_URL}/skill.md`

export const SUPPORT_EMAIL = 'hello@dial.md'

export const LEGAL_ENTITY =
  '[FILL IN: Dial.md operating entity — full legal name]'

export const GOVERNING_LAW = '[FILL IN: EU member state]'

export const COURTS_VENUE =
  '[FILL IN: competent courts — city, EU member state]'

export const LEGAL_LAST_UPDATED = 'July 12, 2026'
