ALTER TABLE "account" ADD COLUMN "stripe_customer_id" text;--> statement-breakpoint
ALTER TABLE "account" ADD CONSTRAINT "account_stripe_customer_id_unique" UNIQUE("stripe_customer_id");