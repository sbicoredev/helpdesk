CREATE TABLE "app"."memberships" (
	"user_id" uuid PRIMARY KEY NOT NULL,
	"organization_id" uuid NOT NULL,
	"role" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "memberships_role_check" CHECK ("app"."memberships"."role" in ('owner', 'admin', 'agent'))
);
--> statement-breakpoint
CREATE TABLE "app"."organizations" (
	"id" uuid PRIMARY KEY DEFAULT gen_random_uuid() NOT NULL,
	"name" text NOT NULL,
	"slug" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "organizations_slug_unique" UNIQUE("slug"),
	CONSTRAINT "organizations_name_length" CHECK (char_length("app"."organizations"."name") between 2 and 60),
	CONSTRAINT "organizations_name_plain" CHECK ("app"."organizations"."name" = btrim("app"."organizations"."name") and "app"."organizations"."name" !~ '[[:cntrl:]]' and "app"."organizations"."name" !~* '(://|www[.]|[a-z0-9][.][a-z]{2,})'),
	CONSTRAINT "organizations_slug_format" CHECK ("app"."organizations"."slug" ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and char_length("app"."organizations"."slug") between 3 and 40)
);
--> statement-breakpoint
ALTER TABLE "app"."memberships" ADD CONSTRAINT "memberships_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."memberships" ADD CONSTRAINT "memberships_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "memberships_organization_id_idx" ON "app"."memberships" USING btree ("organization_id");--> statement-breakpoint
CREATE UNIQUE INDEX "memberships_one_owner_idx" ON "app"."memberships" USING btree ("organization_id") WHERE "app"."memberships"."role" = 'owner';