import type { Metadata } from 'next'

import AccountShell from '@/components/account/account-shell'
import StartForm from '@/components/account/start-form'

export const metadata: Metadata = {
  title: "Create your agent's account · Dial.md"
}

export default function StartPage() {
  return (
    <AccountShell>
      <StartForm />
    </AccountShell>
  )
}
