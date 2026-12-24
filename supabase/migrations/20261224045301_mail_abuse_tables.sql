CREATE TABLE "app"."deleted_emails" (
	"id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"kind" text NOT NULL,
	"recipient" text NOT NULL,
	"created_at" timestamp with time zone NOT NULL,
	"sent_at" timestamp with time zone
);
--> statement-breakpoint
CREATE TABLE "app"."workspace_creations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"user_id" uuid NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "app"."invitations" ADD COLUMN "invited_by" uuid;--> statement-breakpoint
CREATE INDEX "deleted_emails_recipient_idx" ON "app"."deleted_emails" USING btree ("recipient","created_at");--> statement-breakpoint
CREATE INDEX "workspace_creations_user_id_idx" ON "app"."workspace_creations" USING btree ("user_id","created_at");