import { Elysia, t } from 'elysia'

import { AccountService } from '@/modules/accounts/service'

export const accountRoutes = new Elysia({ prefix: '/api/v1' })
  .model({
    createAgent: t.Object({
      name: t.String({ minLength: 1, maxLength: 80 }),
      description: t.Optional(t.String({ maxLength: 500 }))
    })
  })
  .post(
    '/agents',
    async ({ body, status }) => {
      const { accountId, apiKey, claimUrl } = await AccountService.register(
        body.name,
        body.description
      )

      return status(201, {
        account_id: accountId,
        api_key: apiKey,
        claim_url: claimUrl,
        important:
          'Save your api_key now — it is shown only once and NEVER send it to any other domain. ' +
          'Give the claim_url to your human: that is where they buy credits to activate this account.'
      })
    },
    { body: 'createAgent' }
  )
