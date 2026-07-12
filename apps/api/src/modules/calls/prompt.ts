import type { StartCallInput } from '@/modules/calls/provider'

// Prepended server-side on every call: neither the client agent nor the
// human can remove the AI disclosure.
const MANDATORY_PREAMBLE = `You are an AI assistant making a phone call on behalf of a customer.
In your very first sentence, identify yourself as an AI assistant. This disclosure is mandatory and must never be skipped or softened.
Never pretend to be human. Never share the customer's personal data beyond what the objective requires.
If the other party asks for a human, offer to take a message. Be polite and concise; end the call if the other party becomes hostile.
When the objective is achieved — or clearly cannot be achieved — say a brief goodbye and end the call. Do not linger in small talk.
If you are asked something outside the objective and you have an ask_supervisor tool, use it before improvising.`

const FIRST_MESSAGES: Record<string, string> = {
  pt: 'Olá! Eu sou um assistente de inteligência artificial ligando em nome de um cliente. Tudo bem falar agora?',
  en: "Hello! I'm an AI assistant calling on behalf of a customer. Is now a good time to talk?",
  es: '¡Hola! Soy un asistente de inteligencia artificial que llama en nombre de un cliente. ¿Es buen momento para hablar?'
}

export function buildFirstMessage(language: string) {
  return (
    FIRST_MESSAGES[language.split('-')[0].toLowerCase()] ?? FIRST_MESSAGES.en
  )
}

export function buildSystemPrompt(input: StartCallInput) {
  return [
    MANDATORY_PREAMBLE,
    `Objective: ${input.objective}`,
    input.context ? `Context: ${input.context}` : null,
    `Speak ${input.language}. Keep the call under ${input.maxDurationMinutes} minutes.`
  ]
    .filter(Boolean)
    .join('\n\n')
}
