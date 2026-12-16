CREATE TABLE "app"."messages" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"ticket_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"author_type" text NOT NULL,
	"author_id" uuid,
	"author_name" text NOT NULL,
	"body" text NOT NULL,
	"is_internal" boolean DEFAULT false NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "messages_author_type_check" CHECK ("app"."messages"."author_type" in ('customer', 'agent')),
	CONSTRAINT "messages_author_name_length" CHECK (char_length("app"."messages"."author_name") between 1 and 100),
	CONSTRAINT "messages_body_length" CHECK (char_length("app"."messages"."body") between 1 and 5000 and "app"."messages"."body" !~ '^[[:space:]]*$'),
	CONSTRAINT "messages_customer_is_public" CHECK ("app"."messages"."author_type" <> 'customer' or ("app"."messages"."author_id" is null and not "app"."messages"."is_internal"))
);
--> statement-breakpoint
CREATE TABLE "app"."tickets" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"organization_id" uuid NOT NULL,
	"number" integer NOT NULL,
	"subject" text NOT NULL,
	"requester_name" text NOT NULL,
	"requester_email" text NOT NULL,
	"status" text DEFAULT 'open' NOT NULL,
	"priority" text DEFAULT 'normal' NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"updated_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "tickets_organization_id_number_unique" UNIQUE("organization_id","number"),
	CONSTRAINT "tickets_id_organization_id_unique" UNIQUE("id","organization_id"),
	CONSTRAINT "tickets_number_check" CHECK ("app"."tickets"."number" > 0),
	CONSTRAINT "tickets_subject_plain" CHECK (char_length("app"."tickets"."subject") between 1 and 150 and "app"."tickets"."subject" = btrim("app"."tickets"."subject") and "app"."tickets"."subject" !~ '[[:cntrl:]]'),
	CONSTRAINT "tickets_requester_name_plain" CHECK (char_length("app"."tickets"."requester_name") between 1 and 100 and "app"."tickets"."requester_name" = btrim("app"."tickets"."requester_name") and "app"."tickets"."requester_name" !~ '[[:cntrl:]]'),
	CONSTRAINT "tickets_requester_email_format" CHECK ("app"."tickets"."requester_email" = lower(btrim("app"."tickets"."requester_email")) and char_length("app"."tickets"."requester_email") between 3 and 254 and "app"."tickets"."requester_email" ~ '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$'),
	CONSTRAINT "tickets_status_check" CHECK ("app"."tickets"."status" in ('open', 'pending', 'resolved')),
	CONSTRAINT "tickets_priority_check" CHECK ("app"."tickets"."priority" in ('low', 'normal', 'high', 'urgent'))
);
--> statement-breakpoint
ALTER TABLE "app"."messages" ADD CONSTRAINT "messages_author_id_profiles_id_fk" FOREIGN KEY ("author_id") REFERENCES "app"."profiles"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."messages" ADD CONSTRAINT "messages_ticket_id_organization_id_fk" FOREIGN KEY ("ticket_id","organization_id") REFERENCES "app"."tickets"("id","organization_id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD CONSTRAINT "tickets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "messages_ticket_id_created_at_idx" ON "app"."messages" USING btree ("ticket_id","created_at","id");--> statement-breakpoint
CREATE INDEX "tickets_organization_id_updated_at_idx" ON "app"."tickets" USING btree ("organization_id","updated_at","id");