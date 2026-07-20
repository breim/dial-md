CREATE INDEX "call_account_status_idx" ON "call" USING btree ("account_id","status");--> statement-breakpoint
CREATE INDEX "call_account_created_idx" ON "call" USING btree ("account_id","created_at");--> statement-breakpoint
CREATE INDEX "call_status_created_idx" ON "call" USING btree ("status","created_at");