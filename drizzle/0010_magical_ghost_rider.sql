ALTER TYPE "public"."account_status" ADD VALUE 'suspended';--> statement-breakpoint
ALTER TYPE "public"."ledger_entry_type" ADD VALUE 'clawback';--> statement-breakpoint
ALTER TABLE "ledger_entry" ADD COLUMN "stripe_event_id" text;--> statement-breakpoint
ALTER TABLE "ledger_entry" ADD CONSTRAINT "ledger_entry_stripe_event_id_unique" UNIQUE("stripe_event_id");