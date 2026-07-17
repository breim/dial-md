export const emailVerifyEmail = (accountName: string, code: string) => ({
  subject: `Your Dial.md code: ${code}`,
  text:
    `Hi!\n\n` +
    `Your Dial.md verification code is: ${code}\n\n` +
    `It is valid for 15 minutes. Enter it on the activation page for the ` +
    `"${accountName}" agent account, or give it to your agent to confirm via the API.\n\n` +
    `If you did not request this code, ignore this email.`
})

export const keyRotationEmail = (accountName: string, code: string) => ({
  subject: `Code to rotate your API key: ${code}`,
  text:
    `Hi!\n\n` +
    `We received a request to rotate the API key for the ` +
    `"${accountName}" agent account on Dial.md.\n\n` +
    `Confirmation code: ${code} (valid for 15 minutes)\n\n` +
    `If you did not request this, ignore this email and alert your agent: ` +
    `the current key may be compromised.`
})

export const recoveryEmail = (
  accounts: Array<{ id: string; name: string }>,
  code: string
) => {
  const accountList = accounts
    .map(account => `- "${account.name}" (account_id: ${account.id})`)
    .join('\n')

  return {
    subject: 'Dial.md access recovery',
    text:
      `Hi!\n\n` +
      `We received an API key recovery request for this email on Dial.md.\n\n` +
      `Accounts associated with this email:\n${accountList}\n\n` +
      `Recovery code: ${code} (valid for 15 minutes, single use: ` +
      `to recover more than one account, request a new code afterward)\n\n` +
      `Give your agent the code and the account_id of the account you want. ` +
      `It confirms with POST /api/v1/recovery/confirm and receives a new API ` +
      `key and a new purchase link; the old key and link stop working.\n\n` +
      `If you did not request this, ignore this email.`
  }
}
