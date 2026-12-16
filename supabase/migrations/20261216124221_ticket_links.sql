CREATE TABLE "app"."ticket_links" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"token_hash" "bytea" NOT NULL,
	"expires_at" timestamp with time zone DEFAULT now() + interval '30 days' NOT NULL,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_links_token_hash_unique" UNIQUE("token_hash"),
	CONSTRAINT "ticket_links_token_hash_length" CHECK (octet_length("app"."ticket_links"."token_hash") = 32)
);
--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" DROP CONSTRAINT "outbound_emails_kind_check";--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD COLUMN "ticket_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."ticket_links" ADD CONSTRAINT "ticket_links_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "app"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ticket_links_ticket_id_idx" ON "app"."ticket_links" USING btree ("ticket_id");--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD CONSTRAINT "outbound_emails_ticket_id_tickets_id_fk" FOREIGN KEY ("ticket_id") REFERENCES "app"."tickets"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "outbound_emails_ticket_id_idx" ON "app"."outbound_emails" USING btree ("ticket_id");--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD CONSTRAINT "outbound_emails_ticket_check" CHECK ("app"."outbound_emails"."kind" <> 'ticket_confirmation' or "app"."outbound_emails"."ticket_id" is not null);--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD CONSTRAINT "outbound_emails_kind_check" CHECK ("app"."outbound_emails"."kind" in ('invitation', 'ticket_confirmation'));