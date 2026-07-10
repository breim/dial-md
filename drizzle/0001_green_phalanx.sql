CREATE TYPE "public"."call_status" AS ENUM('queued', 'in_progress', 'completed', 'failed');--> statement-breakpoint
CREATE TABLE "call_event" (
	"seq" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "call_event_seq_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"call_id" text NOT NULL,
	"type" text NOT NULL,
	"payload" jsonb,
	"created_at" timestamp DEFAULT now() NOT NULL
);
--> statement-breakpoint
CREATE TABLE "call" (
	"id" text PRIMARY KEY NOT NULL,
	"account_id" text NOT NULL,
	"provider" text NOT NULL,
	"provider_call_id" text,
	"to_number" text NOT NULL,
	"objective" text NOT NULL,
	"context" text,
	"language" text NOT NULL,
	"max_duration_minutes" double precision NOT NULL,
	"status" "call_status" DEFAULT 'queued' NOT NULL,
	"outcome" jsonb,
	"transcript" jsonb,
	"minutes_charged" double precision,
	"created_at" timestamp DEFAULT now() NOT NULL,
	"ended_at" timestamp,
	CONSTRAINT "call_provider_call_id_unique" UNIQUE("provider_call_id")
);
--> statement-breakpoint
ALTER TABLE "call_event" ADD CONSTRAINT "call_event_call_id_call_id_fk" FOREIGN KEY ("call_id") REFERENCES "public"."call"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "call" ADD CONSTRAINT "call_account_id_account_id_fk" FOREIGN KEY ("account_id") REFERENCES "public"."account"("id") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "call_event_call_idx" ON "call_event" USING btree ("call_id");--> statement-breakpoint
CREATE INDEX "call_account_idx" ON "call" USING btree ("account_id");