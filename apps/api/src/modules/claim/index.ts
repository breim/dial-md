import { Elysia, t } from 'elysia'

import { config } from '@/config'
import { html } from '@/lib/html'
import type { Account } from '@/modules/accounts/service'
import { AccountService } from '@/modules/accounts/service'
import { Billing } from '@/modules/billing/stripe'
import { Ledger } from '@/modules/credits/ledger'
import { PACKS } from '@/modules/credits/packs'
import { VerificationService } from '@/modules/verification/service'

const money = (cents: number) =>
  `R$ ${(cents / 100).toFixed(2).replace('.', ',')}`

const packsSection = (token: string) => {
  const packButtons = Object.values(PACKS)
    .map(
      pack => `<form method="post" action="/claim/${token}/checkout" class="pack">
        <span><strong>${pack.name}</strong><br><span class="muted">${money(pack.amountCents)}</span></span>
        <input type="hidden" name="pack" value="${pack.id}">
        <button type="submit">Comprar</button>
      </form>`
    )
    .join('\n')

  return `<h2>Adicionar créditos</h2>
    ${packButtons}
    <p class="muted">Pagamento processado pela Stripe.
    Os créditos aparecem na conta segundos após a confirmação.</p>`
}

const verifyEmailSection = (email: string, token: string) => `
    <h2>Confirme seu e-mail</h2>
    <p>Enviamos um código de verificação para <strong>${Bun.escapeHTML(email)}</strong>.
    Confirme para liberar a compra de créditos.</p>
    <form method="post" action="/claim/${token}/verify-email">
      <label for="code">Código</label>
      <input id="code" name="code" required maxlength="6" inputmode="numeric" placeholder="000000">
      <button type="submit">Confirmar</button>
    </form>
    <p class="muted">Não recebeu? Peça ao seu agente para reenviar
    (POST /api/v1/me/email).</p>`

const noEmailSection = `
    <h2>Adicionar créditos</h2>
    <p>Esta conta ainda não tem e-mail cadastrado. Peça ao seu agente para
    cadastrar um com POST /api/v1/me/email; depois volte aqui para confirmar
    o código enviado.</p>`

const invoicesSection = (token: string) => `
    <form method="post" action="/claim/${token}/billing-portal">
      <button type="submit">Ver faturas</button>
    </form>`

const claimPage = (account: Account, balance: number, token: string) => {
  const purchaseSection = account.emailVerifiedAt
    ? packsSection(token)
    : account.email
      ? verifyEmailSection(account.email, token)
      : noEmailSection

  return html(`
    <h1>📞 Dial.md</h1>
    <p>Conta do agente <strong>${Bun.escapeHTML(account.name)}</strong>
      <span class="badge ${account.status === 'active' ? 'active' : ''}">${
        account.status === 'active' ? 'ativa' : 'aguardando primeiro pagamento'
      }</span></p>
    <p>Saldo atual: <strong>$${(balance / 100).toFixed(2)}</strong></p>
    ${invoicesSection(token)}
    ${purchaseSection}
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
    '/claim/:token/verify-email',
    async ({ params, body, status, redirect }) => {
      const account = await AccountService.findByClaimToken(params.token)

      if (!account) {
        return status(404, 'Claim link not found')
      }

      if (!account.emailVerifiedAt) {
        const result = await VerificationService.verify({
          accountId: account.id,
          purpose: 'email_verify',
          code: body.code
        })

        if (!result.ok) {
          const page = html(
            `<h1>Código inválido ou expirado</h1>
             <p>Confira o código no e-mail mais recente e tente de novo. Se ele
             expirou, peça ao seu agente para reenviar (POST /api/v1/me/email).</p>
             <p><a class="button" href="/claim/${params.token}">Voltar</a></p>`
          )

          return new Response(page.body, { status: 400, headers: page.headers })
        }

        await AccountService.markEmailVerified(account.id)
      }

      return redirect(`/claim/${params.token}`, 303)
    },
    { body: t.Object({ code: t.String({ minLength: 1, maxLength: 6 }) }) }
  )
  .post(
    '/claim/:token/checkout',
    async ({ params, body, status, redirect }) => {
      const account = await AccountService.findByClaimToken(params.token)

      if (!account) {
        return status(404, 'Claim link not found')
      }

      if (!account.email || !account.emailVerifiedAt) {
        return status(403, 'Confirme seu e-mail antes de comprar créditos.')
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
  .post(
    '/claim/:token/billing-portal',
    async ({ params, status, redirect }) => {
      const account = await AccountService.findByClaimToken(params.token)

      if (!account) {
        return status(404, 'Claim link not found')
      }

      if (!account.stripeCustomerId) {
        return html(
          `<h1>Nenhuma fatura ainda</h1>
         <p>Suas faturas aparecem aqui após a primeira compra.</p>
         <p><a class="button" href="/claim/${params.token}">Voltar</a></p>`
        )
      }

      const portalUrl = await Billing.createBillingPortalSession(
        account.stripeCustomerId,
        `${config.baseUrl}/claim/${params.token}`
      )

      if (!portalUrl) {
        return status(503, 'Billing not configured')
      }

      return redirect(portalUrl, 303)
    }
  )
