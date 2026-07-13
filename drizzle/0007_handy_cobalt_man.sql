ALTER TABLE "call" ADD COLUMN "provider_session_id" text;--> statement-breakpoint
ALTER TABLE "call" ADD CONSTRAINT "call_provider_session_id_unique" UNIQUE("provider_session_id");