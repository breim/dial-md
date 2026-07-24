import { describe, expect, it } from 'bun:test'

import {
  buildAgentInstructions,
  buildFirstMessage
} from '@/modules/calls/prompt'
import type { StartCallInput } from '@/modules/calls/provider'
import { ElevenLabsProvider } from '@/providers/elevenlabs'

const input: StartCallInput = {
  callId: 'call_1',
  toNumber: '+5511999990000',
  region: 'br',
  objective: 'book a table for two',
  language: 'pt-BR',
  maxDurationMinutes: 5
}

const captureOutboundBody = async () => {
  const originalFetch = globalThis.fetch
  let captured: string | null = null

  globalThis.fetch = ((_url: string, init: { body: string }) => {
    captured = init.body

    return Promise.resolve(
      new Response(JSON.stringify({ conversation_id: 'conv_1' }), {
        status: 200
      })
    )
  }) as unknown as typeof fetch

  try {
    await new ElevenLabsProvider({
      apiKey: 'el-key',
      agentId: 'agent_1',
      phoneNumberIds: { br: 'pn_1' }
    }).startCall(input)
  } finally {
    globalThis.fetch = originalFetch
  }

  return JSON.parse(captured as unknown as string) as {
    conversation_initiation_client_data: {
      conversation_config_override: {
        agent: {
          first_message: string
          prompt: { prompt: string }
          language: string
        }
      }
    }
  }
}

describe('ElevenLabsProvider.startCall', () => {
  it('overrides the agent with the same instruction set xAI runs', async () => {
    const body = await captureOutboundBody()
    const agent =
      body.conversation_initiation_client_data.conversation_config_override
        .agent

    expect(agent.prompt.prompt).toBe(buildAgentInstructions(input))
    expect(agent.first_message).toBe(buildFirstMessage(input.language))
    expect(agent.language).toBe('pt')
  })
})
