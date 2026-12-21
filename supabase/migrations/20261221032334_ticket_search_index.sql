ALTER TABLE "app"."messages" ADD COLUMN "search_vector" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', "body")) STORED;--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD COLUMN "search_vector" "tsvector" GENERATED ALWAYS AS (to_tsvector('simple', "subject" || ' ' || "requester_name")) STORED;--> statement-breakpoint
CREATE INDEX "messages_search_vector_idx" ON "app"."messages" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "tickets_search_vector_idx" ON "app"."tickets" USING gin ("search_vector");--> statement-breakpoint
CREATE INDEX "tickets_organization_id_requester_email_idx" ON "app"."tickets" USING btree ("organization_id","requester_email" text_pattern_ops);