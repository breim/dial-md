import type { MetadataRoute } from 'next'

import { SITE_URL } from '@/lib/site'

const sitemap = (): MetadataRoute.Sitemap =>
  ['/', '/start', '/privacy', '/terms'].map(path => ({
    url: new URL(path, SITE_URL).href
  }))

export default sitemap
