ALTER TABLE "app"."ticket_links" ADD COLUMN "purpose" text DEFAULT 'view' NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."ticket_links" ADD COLUMN "message_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."ticket_links" ADD CONSTRAINT "ticket_links_message_id_ticket_id_fk" FOREIGN KEY ("message_id","ticket_id") REFERENCES "app"."messages"("id","ticket_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ticket_links_message_id_idx" ON "app"."ticket_links" USING btree ("message_id") WHERE "app"."ticket_links"."message_id" is not null;--> statement-breakpoint
ALTER TABLE "app"."ticket_links" ADD CONSTRAINT "ticket_links_purpose_check" CHECK ("app"."ticket_links"."purpose" in ('view', 'upload'));--> statement-breakpoint
ALTER TABLE "app"."ticket_links" ADD CONSTRAINT "ticket_links_upload_message_check" CHECK (("app"."ticket_links"."purpose" = 'upload') = ("app"."ticket_links"."message_id" is not null));