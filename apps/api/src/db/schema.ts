import {
  doublePrecision,
  index,
  integer,
  jsonb,
  pgEnum,
  pgTable,
  text,
  timestamp
} from 'drizzle-orm/pg-core'

export const accountStatus = pgEnum('account_status', [
  'pending_claim',
  'active'
])

export const ledgerEntryType = pgEnum('ledger_entry_type', [
  'topup',
  'hold',
  'release',
  'debit'
])

export const accounts = pgTable('account', {
  id: text('id')
    .primaryKey()
    .$defaultFn(() => crypto.randomUUID()),
  name: text('name').notNull(),
  description: text('description'),
  apiKeyHash: text('api_key_hash').notNull().unique(),
  claimToken: text('claim_token').notNull().unique(),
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
    toNumber: text('to_number').notNull(),
    region: text('region').notNull(),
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
    endedAt: timestamp('ended_at', { mode: 'date', withTimezone: true })
  },
  table => [index('call_account_idx').on(table.accountId)]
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
    callId: text('call_id'),
    createdAt: timestamp('created_at', { mode: 'date', withTimezone: true })
      .notNull()
      .defaultNow()
  },
  table => [index('ledger_entry_account_idx').on(table.accountId)]
)
