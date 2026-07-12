import { drizzle } from 'drizzle-orm/postgres-js'
import postgres from 'postgres'

import * as schema from '@/db/schema'

function resolveConnectionString() {
  const connectionString = process.env.DATABASE_URL

  if (!connectionString) {
    throw new Error('DATABASE_URL is not set')
  }

  return connectionString
}

// DATABASE_HOST overrides the URL host — set it to a socket dir (e.g. /tmp)
// to bypass Postgres.app's passwordless-TCP permission dialog in local dev.
const hostOverride = process.env.DATABASE_HOST || undefined

const client = postgres(resolveConnectionString(), {
  host: hostOverride,
  max: 10,
  idle_timeout: 20,
  connect_timeout: 10
})

export const db = drizzle(client, { schema })

export type Executor = Pick<typeof db, 'select' | 'insert' | 'update'>
