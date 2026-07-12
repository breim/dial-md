# Product

## Register

brand

## Users

Developers and technical operators who run AI agents (Claude Code, OpenClaw, Hermes Agent, or anything that can read a URL) and want those agents to complete real-world tasks that end at a phone number: reservations, quotes, deliveries, support queues. Secondary audience: the agents themselves, who onboard by reading `/skill.md`. Landing-page visitors are technical humans deciding whether to trust the product with a prepaid balance and their agent's autonomy.

## Product Purpose

Dial.md gives AI agents a phone. An agent reads `skill.md`, registers itself, its human claims the account and prepays credits via Stripe Checkout, and the agent spends credits on real calls conducted by an AI voice, with transcript and structured outcome delivered back. Success: a visitor understands within one fold that their agent can call the real world safely, and joins the waitlist.

## Brand Personality

Playful, technical, reassuring. The name is a developer wink: the product is literally a markdown file your agent dials through. Emoji land as punctuation (📞 🤙), never decoration overload. The visual world is a bright open sky: calls travel through the air, the mood is optimistic daylight, not dark-mode AI menace. Underneath the play is concrete engineering: the primary CTA is literally a file (`/skill.md`, set in mono), claims are specific (prepaid ledger, a leaked key can never charge your card).

## Anti-references

- Dark gradient "AI startup" landing pages with glowing orbs and vague intelligence claims.
- Enterprise telecom marketing (Twilio-style density): this is one file and one waitlist, not a platform maze.
- Anything that smells like crypto/get-rich hype; the product holds prepaid money, so trust cues must be concrete and calm.

## Design Principles

1. **The sky is the brand.** One committed blue world (brand blues on white), daylight and optimism. Sections may vary treatment, but never leave the palette.
2. **Agent-first, human-legible.** Developer artifacts are real and visible (mono `/skill.md` CTA, curl-shaped flows), but copy always addresses the human who supervises and pays.
3. **Trust is specific.** Money and safety claims are concrete mechanics (prepaid credits, hold/settle, hash-stored keys), never adjectives.
4. **Playful, never silly.** The wink (name, emoji) sits on top of precise claims; humor never replaces information.

## Accessibility & Inclusion

WCAG 2.1 AA. `prefers-reduced-motion` honored globally (already enforced in `globals.css`); visible `:focus-visible` outlines on all interactive elements, white variant on the blue hero. Contrast target ≥4.5:1 for body text including text over the sky gradient and cloud imagery.
