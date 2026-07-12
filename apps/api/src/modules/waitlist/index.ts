import { Elysia, t } from 'elysia'

import { db } from '@/db/client'
import { waitlistSignups } from '@/db/schema'

export const waitlistRoutes = new Elysia().post(
  '/api/v1/waitlist',
  async ({ body, set }) => {
    await db
      .insert(waitlistSignups)
      .values({ email: body.email.trim().toLowerCase() })
      .onConflictDoNothing()

    set.status = 201

    return { ok: true }
  },
  {
    body: t.Object({
      email: t.String({ format: 'email', maxLength: 254 })
    })
  }
)
