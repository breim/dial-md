export const emailVerifyEmail = (accountName: string, code: string) => ({
  subject: `Seu código CallMe Maybe: ${code}`,
  text:
    `Olá!\n\n` +
    `Seu código de verificação do CallMe Maybe é: ${code}\n\n` +
    `Ele vale por 15 minutos. Digite-o na página de ativação da conta do agente ` +
    `"${accountName}" ou informe ao seu agente para confirmar pela API.\n\n` +
    `Se você não pediu este código, ignore este e-mail.`
})

export const keyRotationEmail = (accountName: string, code: string) => ({
  subject: `Código para trocar a chave de API: ${code}`,
  text:
    `Olá!\n\n` +
    `Recebemos um pedido para trocar a chave de API da conta do agente ` +
    `"${accountName}" no CallMe Maybe.\n\n` +
    `Código de confirmação: ${code} (vale por 15 minutos)\n\n` +
    `Se você não pediu isso, ignore este e-mail e avise seu agente: ` +
    `a chave atual pode estar comprometida.`
})

export const recoveryEmail = (
  accounts: Array<{ id: string; name: string }>,
  code: string
) => {
  const accountList = accounts
    .map(account => `- "${account.name}" (account_id: ${account.id})`)
    .join('\n')

  return {
    subject: 'Recuperação de acesso ao Dial.md',
    text:
      `Olá!\n\n` +
      `Recebemos um pedido de recuperação de chave de API para este e-mail no Dial.md.\n\n` +
      `Contas associadas a este e-mail:\n${accountList}\n\n` +
      `Código de recuperação: ${code} (vale por 15 minutos, uso único: ` +
      `para recuperar mais de uma conta, peça um novo código depois)\n\n` +
      `Informe ao seu agente o código e o account_id da conta desejada. ` +
      `Ele confirma com POST /api/v1/recovery/confirm e recebe uma nova chave ` +
      `de API e um novo link de compra; a chave e o link antigos deixam de ` +
      `funcionar.\n\n` +
      `Se você não pediu isso, ignore este e-mail.`
  }
}
