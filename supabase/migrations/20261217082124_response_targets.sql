-- Written by drizzle-kit and then adjusted for a database that already holds
-- tickets. The four columns that every ticket must have are added without NOT
-- NULL, and tickets_pause_matches_status is left out: the next migration fills
-- in the existing rows and then adds both, so nothing here fails on old data.
CREATE TABLE "app"."response_targets" (
	"organization_id" uuid NOT NULL,
	"priority" text NOT NULL,
	"first_response_minutes" integer NOT NULL,
	"resolution_minutes" integer NOT NULL,
	CONSTRAINT "response_targets_organization_id_priority_pk" PRIMARY KEY("organization_id","priority"),
	CONSTRAINT "response_targets_priority_check" CHECK ("app"."response_targets"."priority" in ('low', 'normal', 'high', 'urgent')),
	CONSTRAINT "response_targets_first_response_range" CHECK ("app"."response_targets"."first_response_minutes" between 1 and 43200),
	CONSTRAINT "response_targets_resolution_range" CHECK ("app"."response_targets"."resolution_minutes" between 1 and 43200),
	CONSTRAINT "response_targets_first_before_resolution" CHECK ("app"."response_targets"."first_response_minutes" <= "app"."response_targets"."resolution_minutes")
);
--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD COLUMN "first_response_target_seconds" integer;--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD COLUMN "resolution_target_seconds" integer;--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD COLUMN "first_response_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD COLUMN "first_responded_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD COLUMN "resolution_due_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD COLUMN "resolved_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD COLUMN "paused_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD COLUMN "paused_seconds" integer DEFAULT 0 NOT NULL;--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD COLUMN "first_response_breach_notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD COLUMN "resolution_breach_notified_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "app"."response_targets" ADD CONSTRAINT "response_targets_organization_id_organizations_id_fk" FOREIGN KEY ("organization_id") REFERENCES "app"."organizations"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "tickets_first_response_due_idx" ON "app"."tickets" USING btree ("first_response_due_at") WHERE "app"."tickets"."first_response_breach_notified_at" is null and "app"."tickets"."first_responded_at" is null and "app"."tickets"."resolved_at" is null;--> statement-breakpoint
CREATE INDEX "tickets_resolution_due_idx" ON "app"."tickets" USING btree ("resolution_due_at") WHERE "app"."tickets"."resolution_breach_notified_at" is null and "app"."tickets"."status" = 'open';--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD CONSTRAINT "tickets_targets_positive" CHECK ("app"."tickets"."first_response_target_seconds" > 0 and "app"."tickets"."resolution_target_seconds" > 0);--> statement-breakpoint
ALTER TABLE "app"."tickets" ADD CONSTRAINT "tickets_paused_seconds_check" CHECK ("app"."tickets"."paused_seconds" >= 0);