import { Elysia } from 'elysia'

import { AccountService } from '@/modules/accounts/service'

export const auth = new Elysia({ name: 'auth' }).macro({
  requireAgent: {
    async resolve({ headers, status }) {
      const header = headers.authorization
      const key = header?.startsWith('Bearer ') ? header.slice(7) : undefined

      if (!key) {
        return status(401, { error: 'Missing Authorization: Bearer <api_key>' })
      }

      const account = await AccountService.findByApiKey(key)

      if (!account) {
        return status(401, { error: 'Invalid api_key' })
      }

      if (account.status === 'suspended') {
        return status(403, {
          error:
            'This account is suspended because a payment was reversed. Contact support.'
        })
      }

      return { account }
    }
  }
})
