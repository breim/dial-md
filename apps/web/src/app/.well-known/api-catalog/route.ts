import { API_BASE_URL, SKILL_MD_URL } from '@/lib/site'

const catalog = {
  linkset: [
    {
      anchor: `${API_BASE_URL}/api/v1`,
      'service-doc': [{ href: SKILL_MD_URL, type: 'text/markdown' }]
    }
  ]
}

export const GET = () =>
  new Response(JSON.stringify(catalog), {
    headers: {
      'content-type': 'application/linkset+json',
      'cache-control': 'public, max-age=300'
    }
  })
