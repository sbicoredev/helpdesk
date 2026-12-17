ALTER TABLE "app"."outbound_emails" DROP CONSTRAINT "outbound_emails_kind_check";--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" DROP CONSTRAINT "outbound_emails_ticket_check";--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD COLUMN "message_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD CONSTRAINT "outbound_emails_message_id_messages_id_fk" FOREIGN KEY ("message_id") REFERENCES "app"."messages"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "outbound_emails_message_id_idx" ON "app"."outbound_emails" USING btree ("message_id");--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD CONSTRAINT "outbound_emails_message_check" CHECK ("app"."outbound_emails"."kind" <> 'ticket_reply' or "app"."outbound_emails"."message_id" is not null);--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD CONSTRAINT "outbound_emails_kind_check" CHECK ("app"."outbound_emails"."kind" in ('invitation', 'ticket_confirmation', 'ticket_reply'));--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD CONSTRAINT "outbound_emails_ticket_check" CHECK ("app"."outbound_emails"."kind" = 'invitation' or "app"."outbound_emails"."ticket_id" is not null);