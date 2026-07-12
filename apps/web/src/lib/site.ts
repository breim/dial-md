export const SKILL_MD_URL = 'https://dial.md/skill.md'

export const SUPPORT_EMAIL = 'hello@dial.md'

export const API_BASE_URL =
  process.env.NODE_ENV === 'production'
    ? 'https://dial.md'
    : 'http://localhost:3001'
