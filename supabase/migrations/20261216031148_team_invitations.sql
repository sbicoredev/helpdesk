CREATE TABLE "app"."invitations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"email" text NOT NULL,
	"role" text NOT NULL,
	"expires_at" timestamp with time zone DEFAULT now() + interval '7 days' NOT NULL,
	"accepted_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "invitations_role_check" CHECK ("app"."invitations"."role" in ('admin', 'agent')),
	CONSTRAINT "invitations_email_format" CHECK ("app"."invitations"."email" = lower(btrim("app"."invitations"."email")) and char_length("app"."invitations"."email") between 3 and 254 and "app"."invitations"."email" ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
	CONSTRAINT "invitations_closed_once" CHECK (not ("app"."invitations"."accepted_at" is not null and "app"."invitations"."revoked_at" is not null))
);
--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD COLUMN "invitation_id" uuid;--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD CONSTRAINT "invitations_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "invitations_organization_id_idx" ON "app"."invitations" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "invitations_open_email_idx" ON "app"."invitations" USING btree ("organization_id","email") WHERE "app"."invitations"."accepted_at" is null and "app"."invitations"."revoked_at" is null;--> statement-breakpoint
CREATE INDEX "invitations_email_idx" ON "app"."invitations" USING btree ("email") WHERE "app"."invitations"."accepted_at" is null and "app"."invitations"."revoked_at" is null;--> statement-breakpoint
ALTER TABLE "app"."outbound_emails" ADD CONSTRAINT "outbound_emails_invitation_id_invitations_id_fk" FOREIGN KEY ("invitation_id") REFERENCES "app"."invitations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "outbound_emails_invitation_id_idx" ON "app"."outbound_emails" USING btree ("invitation_id");--> statement-breakpoint
CREATE INDEX "outbound_emails_recipient_idx" ON "app"."outbound_emails" USING btree ("recipient","created_at");