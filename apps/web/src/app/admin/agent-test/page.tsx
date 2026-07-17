import type { Metadata } from 'next'

import AccountShell from '@/components/account/account-shell'
import AgentTestConsole from '@/components/admin/agent-test-console'

export const metadata: Metadata = {
  title: 'Agent test console · Dial.md'
}

export default function AgentTestPage() {
  return (
    <AccountShell>
      <AgentTestConsole />
    </AccountShell>
  )
}
