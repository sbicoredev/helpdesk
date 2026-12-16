CREATE TABLE "app"."outbound_emails" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"recipient" text NOT NULL,
	"status" text DEFAULT 'pending' NOT NULL,
	"attempts" integer DEFAULT 0 NOT NULL,
	"next_attempt_at" timestamp with time zone DEFAULT now() NOT NULL,
	"sent_at" timestamp with time zone,
	"last_error" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "outbound_emails_kind_check" CHECK ("app"."outbound_emails"."kind" in ('invitation')),
	CONSTRAINT "outbound_emails_status_check" CHECK ("app"."outbound_emails"."status" in ('pending', 'sent', 'failed')),
	CONSTRAINT "outbound_emails_attempts_check" CHECK ("app"."outbound_emails"."attempts" >= 0),
	CONSTRAINT "outbound_emails_recipient_length" CHECK (char_length("app"."outbound_emails"."recipient") between 3 and 254)
);
--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD CONSTRAINT "outbound_emails_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "outbound_emails_organization_id_idx" ON "app"."outbound_emails" USING btree ("organization_id");--> statement-breakpoint
CREATE INDEX "outbound_emails_due_idx" ON "app"."outbound_emails" USING btree ("next_attempt_at") WHERE "app"."outbound_emails"."status" = 'pending';--> statement-breakpoint
CREATE INDEX "outbound_emails_sent_at_idx" ON "app"."outbound_emails" USING btree ("sent_at") WHERE "app"."outbound_emails"."status" = 'sent';