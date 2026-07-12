ALTER TABLE "ledger_entry" RENAME COLUMN "minutes" TO "amount_usd_cents";--> statement-breakpoint
ALTER TABLE "ledger_entry" ALTER COLUMN "amount_usd_cents" SET DATA TYPE integer USING round("amount_usd_cents" * 25)::integer;--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "region" text;--> statement-breakpoint
UPDATE "call" SET "region" = CASE
  WHEN "to_number" LIKE '+1%' THEN 'us'
  WHEN "to_number" LIKE '+55%' THEN 'br'
  WHEN "to_number" LIKE '+91%' THEN 'in'
  ELSE 'eu' END;--> statement-breakpoint
ALTER TABLE "call" ALTER COLUMN "region" SET NOT NULL;--> statement-breakpoint
ALTER TABLE "call" ADD COLUMN "cost_usd_cents" integer;
