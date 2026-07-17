import { Elysia } from 'elysia'

// Best-effort abuse throttle for the email-sending endpoints. Counters live in
// this process only: with more than one API instance each enforces the limit
// on its own (effective limit multiplies by instance count) — move the store
// to Postgres/Redis before scaling out. A forged X-Forwarded-For can dodge the
// 'ip' rules, which is why registration and recovery also cap per recipient
// 'email' — that key is the actual bombing target and cannot be forged away.
export type RateRule = {
  name: string
  limit: number
  windowMs: number
  by: 'ip' | 'email'
}

interface Bucket {
  count: number
  resetAt: number
}

const buckets = new Map<string, Bucket>()
let lastPrune = 0

const prune = (now: number) => {
  if (now - lastPrune < 60_000) {
    return
  }

  lastPrune = now

  for (const [key, bucket] of buckets) {
    if (now >= bucket.resetAt) {
      buckets.delete(key)
    }
  }
}

const clientIp = (request: Request, address?: string) => {
  const forwarded = request.headers.get('x-forwarded-for')?.split(',')[0].trim()

  return forwarded || address || null
}

const ruleKey = (
  rule: RateRule,
  request: Request,
  address: string | undefined,
  body: unknown
) => {
  if (rule.by === 'email') {
    const email = (body as { email?: string } | undefined)?.email
      ?.trim()
      .toLowerCase()

    return email ? `${rule.name}:${email}` : null
  }

  const ip = clientIp(request, address)

  return ip ? `${rule.name}:${ip}` : null
}

export const rateLimit = new Elysia({ name: 'rate-limit' }).macro({
  rateLimit(rules: RateRule[]) {
    return {
      beforeHandle({ request, server, body, set, status }) {
        const now = Date.now()

        prune(now)

        const address = server?.requestIP(request)?.address
        const pending: Array<{ key: string; rule: RateRule; bucket?: Bucket }> =
          []

        for (const rule of rules) {
          const key = ruleKey(rule, request, address, body)

          if (!key) {
            continue
          }

          const existing = buckets.get(key)
          const bucket =
            existing && now < existing.resetAt ? existing : undefined

          if (bucket && bucket.count >= rule.limit) {
            set.headers['retry-after'] = Math.ceil(
              (bucket.resetAt - now) / 1000
            ).toString()

            return status(429, {
              error: 'Too many requests. Try again later.'
            })
          }

          pending.push({ key, rule, bucket })
        }

        for (const { key, rule, bucket } of pending) {
          if (bucket) {
            bucket.count += 1
          } else {
            buckets.set(key, { count: 1, resetAt: now + rule.windowMs })
          }
        }
      }
    }
  }
})
