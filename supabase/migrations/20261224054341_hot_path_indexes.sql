CREATE INDEX "attachments_message_id_idx" ON "app"."attachments" USING btree ("message_id");--> statement-breakpoint
CREATE INDEX "attachments_uploader_id_idx" ON "app"."attachments" USING btree ("uploader_id");--> statement-breakpoint
CREATE INDEX "session_devices_user_id_idx" ON "app"."session_devices" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "messages_author_id_idx" ON "app"."messages" USING btree ("author_id");--> statement-breakpoint
CREATE INDEX "tickets_assignee_id_idx" ON "app"."tickets" USING btree ("assignee_id");