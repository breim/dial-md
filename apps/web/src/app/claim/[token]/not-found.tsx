import AccountShell from '@/components/account/account-shell'

export default function ClaimNotFound() {
  return (
    <AccountShell>
      <h1 className="text-3xl font-extrabold tracking-tight text-balance">
        Claim link not found
      </h1>
      <p className="leading-relaxed text-slate-600">
        This link is no longer valid. If the account was recovered, use the most
        recent link your agent gave you.
      </p>
    </AccountShell>
  )
}
