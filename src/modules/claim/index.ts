import { Elysia, t } from 'elysia'

import { html } from '@/lib/html'
import type { Account } from '@/modules/accounts/service'
import { AccountService } from '@/modules/accounts/service'
import { Billing } from '@/modules/billing/stripe'
import { Ledger } from '@/modules/credits/ledger'
import { PACKS } from '@/modules/credits/packs'

const money = (cents: number) =>
  `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`

const claimPage = (account: Account, balance: number, token: string) => {
  const packButtons = Object.values(PACKS)
    .map(
      pack => `<form method="post" action="/claim/${token}/checkout" class="pack">
        <span><strong>${pack.name}</strong><br><span class="muted">${money(pack.amountCents)}</span></span>
        <input type="hidden" name="pack" value="${pack.id}">
        <button type="submit">Comprar</button>
      </form>`
    )
    .join('\n')

  return html(`
    <h1>📞 CallMe Maybe</h1>
    <p>Conta do agente <strong>${Bun.escapeHTML(account.name)}</strong>
      <span class="badge ${account.status === 'active' ? 'active' : ''}">${
        account.status === 'active' ? 'ativa' : 'aguardando primeiro pagamento'
      }</span></p>
    <p>Saldo atual: <strong>${balance.toFixed(1)} minutos</strong></p>
    <h2>Adicionar créditos</h2>
    ${packButtons}
    <p class="muted">Pagamento processado pela Stripe (Pix ou cartão).
    Os créditos aparecem na conta segundos após a confirmação.</p>
  `)
}

export const claimRoutes = new Elysia()
  .get('/claim/success', () =>
    html(
      `<h1>✅ Pagamento recebido</h1>
       <p>Seus créditos estarão disponíveis em instantes.
       Pode avisar seu agente que ele já consegue ver o saldo em <code>GET /api/v1/me/credits</code>.</p>`
    )
  )
  .get('/claim/cancelled', () =>
    html(
      `<h1>Pagamento cancelado</h1><p>Nada foi cobrado. Você pode tentar de novo pelo mesmo link.</p>`
    )
  )
  .get('/claim/:token', async ({ params, status }) => {
    const account = await AccountService.findByClaimToken(params.token)

    if (!account) {
      return status(404, 'Claim link not found')
    }

    return claimPage(account, await Ledger.balance(account.id), params.token)
  })
  .post(
    '/claim/:token/checkout',
    async ({ params, body, status, redirect }) => {
      const account = await AccountService.findByClaimToken(params.token)

      if (!account) {
        return status(404, 'Claim link not found')
      }

      const pack = PACKS[body.pack]

      if (!pack) {
        return status(400, 'Unknown pack')
      }

      const checkoutUrl = await Billing.createTopupSession(account, pack)

      if (!checkoutUrl) {
        return status(503, 'Billing not configured')
      }

      return redirect(checkoutUrl, 303)
    },
    { body: t.Object({ pack: t.String() }) }
  )
