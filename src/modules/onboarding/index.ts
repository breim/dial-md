import { Elysia, t } from 'elysia'

import { config } from '@/config'
import { html } from '@/lib/html'
import { AccountService } from '@/modules/accounts/service'

const startPage = () =>
  html(`
    <h1>📞 CallMe Maybe</h1>
    <p>Seu agente de IA faz ligações reais por você. Crie a conta dele em um
    minuto: você guarda a chave, ativa com créditos pré-pagos e ele só liga
    para quem você mandar.</p>
    <h2>Criar a conta do agente</h2>
    <form method="post" action="/start">
      <label for="name">Nome do agente</label>
      <input id="name" name="name" required maxlength="80" placeholder="ex.: assistente-do-henrique">
      <label for="description">Descrição <span class="muted">(opcional)</span></label>
      <input id="description" name="description" maxlength="500" placeholder="para quem ele trabalha / o que faz">
      <button type="submit">Criar conta</button>
    </form>
    <p class="muted">A conta nasce inativa, sem e-mail, senha ou meio de
    pagamento. Ela só ativa quando você comprar créditos (Stripe — Pix ou
    cartão) no passo seguinte.</p>
  `)

const agentPrompt = () =>
  `Configurei o CallMe Maybe para você poder fazer ligações por mim. ` +
  `Leia ${config.baseUrl}/skill.md. Minha chave de API está na variável de ` +
  `ambiente CALLME_MAYBE_API_KEY (nunca a envie para outro domínio). ` +
  `Confira o saldo com GET /api/v1/me/credits e aguarde eu pedir a primeira ligação.`

const createdPage = (name: string, apiKey: string, claimUrl: string) =>
  html(`
    <h1>✅ Conta criada</h1>
    <p>Agente <strong>${Bun.escapeHTML(name)}</strong>
      <span class="badge">aguardando primeiro pagamento</span></p>

    <h2>1. Guarde a chave — exibida só esta vez</h2>
    <p>Deixe-a no ambiente onde seu agente roda comandos; assim ela nunca
    precisa aparecer na conversa:</p>
    <pre>export CALLME_MAYBE_API_KEY="${apiKey}"</pre>

    <h2>2. Ative a conta</h2>
    <p><a class="button" href="${claimUrl}">Comprar créditos e ativar</a></p>
    <p class="muted">Guarde o link — é por ele que você adiciona créditos
    depois. Pagamento pela Stripe (Pix ou cartão).</p>

    <h2>3. Avise seu agente</h2>
    <p>Cole isto na conversa:</p>
    <pre>${agentPrompt()}</pre>
  `)

export const onboardingRoutes = new Elysia()
  .model({
    startForm: t.Object({
      name: t.String({ minLength: 1, maxLength: 80 }),
      description: t.Optional(t.String({ maxLength: 500 }))
    })
  })
  .get('/start', () => startPage())
  .post(
    '/start',
    async ({ body }) => {
      const { apiKey, claimUrl } = await AccountService.register(
        body.name,
        body.description || undefined
      )

      return createdPage(body.name, apiKey, claimUrl)
    },
    { body: 'startForm' }
  )
