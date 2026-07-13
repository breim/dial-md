import { Elysia } from 'elysia'

import { config } from '@/config'

export const onboardingRoutes = new Elysia().get('/start', ({ redirect }) =>
  redirect(`${config.webUrl}/start`)
)
