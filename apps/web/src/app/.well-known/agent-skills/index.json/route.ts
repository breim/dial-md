import { createHash } from 'node:crypto'

import { getSkillMd } from '@/lib/skill'
import { SKILL_MD_URL } from '@/lib/site'

export const GET = async () => {
  const skillMd = await getSkillMd()
  const digest = createHash('sha256').update(skillMd).digest('hex')
  const description = skillMd.match(/^description: (.+)$/m)?.[1] ?? ''

  const index = {
    $schema: 'https://schemas.agentskills.io/discovery/0.2.0/schema.json',
    skills: [
      {
        name: 'dial',
        type: 'skill-md',
        description,
        url: SKILL_MD_URL,
        digest: `sha256:${digest}`
      }
    ]
  }

  return Response.json(index, {
    headers: { 'cache-control': 'public, max-age=300' }
  })
}
