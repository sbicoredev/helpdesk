CREATE TABLE "app"."attachments" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"ticket_id" uuid NOT NULL,
	"message_id" uuid,
	"uploader_id" uuid,
	"object_path" text GENERATED ALWAYS AS ("organization_id"::text || '/' || "ticket_id"::text || '/' || "id"::text || case "mime_type" when 'image/png' then '.png' when 'image/jpeg' then '.jpg' when 'image/webp' then '.webp' when 'application/pdf' then '.pdf' end) STORED NOT NULL,
	"file_name" text NOT NULL,
	"mime_type" text NOT NULL,
	"size_bytes" integer NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"discarded_at" timestamp with time zone,
	CONSTRAINT "attachments_mime_type_check" CHECK ("app"."attachments"."mime_type" in ('image/png', 'image/jpeg', 'image/webp', 'application/pdf')),
	CONSTRAINT "attachments_size_bytes_check" CHECK ("size_bytes" between 1 and 4194304),
	CONSTRAINT "attachments_file_name_plain" CHECK (char_length("app"."attachments"."file_name") between 1 and 255 and "app"."attachments"."file_name" = btrim("app"."attachments"."file_name") and "app"."attachments"."file_name" !~ '[[:cntrl:]]'),
	CONSTRAINT "attachments_discarded_unattached" CHECK ("app"."attachments"."discarded_at" is null or "app"."attachments"."message_id" is null)
);
--> statement-breakpoint
ALTER TABLE "app"."messages" ADD CONSTRAINT "messages_id_ticket_id_unique" UNIQUE("id","ticket_id");--> statement-breakpoint
ALTER TABLE "app"."attachments" ADD CONSTRAINT "attachments_uploader_id_profiles_id_fk" FOREIGN KEY ("uploader_id") REFERENCES "app"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."attachments" ADD CONSTRAINT "attachments_ticket_id_organization_id_fk" FOREIGN KEY ("ticket_id","organization_id") REFERENCES "app"."tickets"("id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."attachments" ADD CONSTRAINT "attachments_message_id_ticket_id_fk" FOREIGN KEY ("message_id","ticket_id") REFERENCES "app"."messages"("id","ticket_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "attachments_ticket_id_idx" ON "app"."attachments" USING btree ("ticket_id");--> statement-breakpoint
CREATE INDEX "attachments_unattached_idx" ON "app"."attachments" USING btree ("created_at") WHERE "app"."attachments"."message_id" is null;