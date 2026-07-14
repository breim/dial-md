import { fileURLToPath } from 'node:url'

import { drizzle } from 'drizzle-orm/postgres-js'
import { migrate } from 'drizzle-orm/postgres-js/migrator'
import postgres from 'postgres'

const connectionString = process.env.DATABASE_URL

if (!connectionString) {
  throw new Error('DATABASE_URL is not set')
}

const hostOverride = process.env.DATABASE_HOST || undefined

const client = postgres(connectionString, { host: hostOverride, max: 1 })

await migrate(drizzle(client), {
  migrationsFolder: fileURLToPath(
    new URL('../../../../drizzle', import.meta.url)
  )
})

await client.end()

console.warn('✅ migrations applied')
