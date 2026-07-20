import {
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp,
  uniqueIndex
} from 'drizzle-orm/pg-core'

import type { Region } from '@/modules/calls/regions'
import type { VerificationPurpose } from '@/modules/verification/service'

export const accountStatus = pgEnum('account_status', [
  'pending_claim',
  'active',
  'suspended'
])

// 'clawback' reverses a topup whose payment was refunded or disputed. The
// balance sum treats every type outside topup/release as negative, so it needs
// no change to account for it.
export const ledgerEntryType = pgEnum('ledger_entry_type', [
  'topup',
  'hold',
  'release',
  'debit',
  'clawback'
])

export const accounts = pgTable('account', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  description: text('description'),
  email: text('email'),
  emailVerifiedAt: timestamp('email_verified_at', {
    mode: 'date',
    withTimezone: true
  }),
  apiKeyHash: text('api_key_hash').notNull().unique(),
  claimToken: text('claim_token').notNull().unique(),
  stripeCustomerId: text('stripe_customer_id').unique(),
  status: accountStatus('status').notNull().default('pending_claim'),
  createdAt: timestamp('created_at', { mode: 'date', withTimezone: true })
    .notNull()
    .defaultNow()
})

export const callStatus = pgEnum('call_status', [
  'queued',
  'in_progress',
  'completed',
  'failed'
])

export const calls = pgTable(
  'call',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    provider: text('provider').notNull(),
    providerCallId: text('provider_call_id').unique(),
    // xAI realtime session id from the incoming-call webhook; correlates a
    // call row with xAI-side observability (recordings, transcripts).
    providerSessionId: text('provider_session_id').unique(),
    toNumber: text('to_number').notNull(),
    region: text('region').$type<Region>().notNull(),
    objective: text('objective').notNull(),
    context: text('context'),
    language: text('language').notNull(),
    maxDurationMinutes: doublePrecision('max_duration_minutes').notNull(),
    status: callStatus('status').notNull().default('queued'),
    outcome: jsonb('outcome'),
    transcript: jsonb('transcript'),
    minutesCharged: doublePrecision('minutes_charged'),
    costUsdCents: integer('cost_usd_cents'),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true })
      .notNull()
      .defaultNow(),
    endedAt: timestamp('ended_at', { mode: 'date', withTimezone: true }),
    scrubbedAt: timestamp('scrubbed_at', { mode: 'date', withTimezone: true })
  },
  table => [
    index('call_account_idx').on(table.accountId),
    // Serves the per-account abuse caps (concurrent, per-number, per-hour)
    // taken on every create, and the status sweeps that ran as full scans.
    index('call_account_status_idx').on(table.accountId, table.status),
    index('call_account_created_idx').on(table.accountId, table.createdAt),
    index('call_status_created_idx').on(table.status, table.createdAt)
  ]
)

export const callEvents = pgTable(
  'call_event',
  {
    seq: integer('seq').primaryKey().generatedAlwaysAsIdentity(),
    callId: text('call_id')
      .notNull()
      .references(() => calls.id),
    type: text('type').notNull(),
    payload: jsonb('payload'),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true })
      .notNull()
      .defaultNow()
  },
  table => [index('call_event_call_idx').on(table.callId)]
)

export const waitlistSignups = pgTable('waitlist_signup', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  email: text('email').notNull().unique(),
  createdAt: timestamp('created_at', { mode: 'date', withTimezone: true })
    .notNull()
    .defaultNow()
})

export const verificationCodes = pgTable(
  'verification_code',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    accountId: text('account_id').references(() => accounts.id),
    email: text('email').notNull(),
    purpose: text('purpose').$type<VerificationPurpose>().notNull(),
    codeHash: text('code_hash').notNull(),
    expiresAt: timestamp('expires_at', {
      mode: 'date',
      withTimezone: true
    }).notNull(),
    consumedAt: timestamp('consumed_at', { mode: 'date', withTimezone: true }),
    attempts: integer('attempts').notNull().default(0),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true })
      .notNull()
      .defaultNow()
  },
  table => [
    index('verification_code_email_purpose_idx').on(table.email, table.purpose),
    index('verification_code_account_purpose_idx').on(
      table.accountId,
      table.purpose
    )
  ]
)

export const ledgerEntries = pgTable(
  'ledger_entry',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    type: ledgerEntryType('type').notNull(),
    amountUsdCents: integer('amount_usd_cents').notNull(),
    stripeSessionId: text('stripe_session_id').unique(),
    // Idempotency key for reversals: stripe_session_id is already taken by the
    // topup row a clawback reverses, so it cannot serve both.
    stripeEventId: text('stripe_event_id').unique(),
    callId: text('call_id'),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true })
      .notNull()
      .defaultNow()
  },
  table => [index('ledger_entry_account_idx').on(table.accountId)]
)

// Scoped to the account on purpose: a global list would let one customer
// blocklist a number for everyone else.
export const suppressedNumbers = pgTable(
  'suppressed_number',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    number: text('number').notNull(),
    callId: text('call_id').references(() => calls.id),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true })
      .notNull()
      .defaultNow()
  },
  table => [
    uniqueIndex('suppressed_number_account_number_idx').on(
      table.accountId,
      table.number
    )
  ]
)

// Holds the verdict category only, never the rejected objective: the point is
// to count how often an account probes the screen, not to archive what it
// tried to say.
export const screeningRejections = pgTable(
  'screening_rejection',
  {
    id: text('id')
      .primaryKey()
      .$defaultFn(() => crypto.randomUUID()),
    accountId: text('account_id')
      .notNull()
      .references(() => accounts.id),
    category: text('category').notNull(),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true })
      .notNull()
      .defaultNow()
  },
  table => [
    index('screening_rejection_account_created_idx').on(
      table.accountId,
      table.createdAt
    )
  ]
)
