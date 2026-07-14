import { getSkillMd } from '@/lib/skill'

export const GET = async () =>
  new Response(await getSkillMd(), {
    headers: {
      'content-type': 'text/markdown; charset=utf-8',
      'cache-control': 'public, max-age=300'
    }
  })
