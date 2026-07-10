CREATE TYPE "public"."account_status" AS ENUM('pending_claim', 'active');--> statement-breakpoint
CREATE TYPE "public"."ledger_entry_type" AS ENUM('topup', 'hold', 'release', 'debit');--> statement-breakpoint
CREATE TABLE "account" (
	"id" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"description" text,
	"api_key_hash" text NOT NULL,
	"claim_token" text NOT NULL,
	"status" "account_status" DEFAULT 'pending_claim' NOT NULL,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "account_api_key_hash_unique" UNIQUE("api_key_hash"),
	CONSTRAINT "account_claim_token_unique" UNIQUE("claim_token")
);
--> statement-breakpoint
CREATE TABLE "ledger_entry" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"type" "ledger_entry_type" NOT NULL,
	"minutes" double precision NOT NULL,
	"stripe_session_id" text,
	"call_id" text,
	"created_at" timestamp DEFAULT now() NOT NULL,
	CONSTRAINT "ledger_entry_stripe_session_id_unique" UNIQUE("stripe_session_id")
);
--> statement-breakpoint
ALTER TABLE "ledger_entry" ADD CONSTRAINT "ledger_entry_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ledger_entry_account_idx" ON "ledger_entry" USING btree ("account_id");