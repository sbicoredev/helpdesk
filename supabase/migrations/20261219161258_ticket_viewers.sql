CREATE TABLE "app"."ticket_viewers" (
	"ticket_id" uuid NOT NULL,
	"organization_id" uuid NOT NULL,
	"user_id" uuid NOT NULL,
	"is_replying" boolean DEFAULT false NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "ticket_viewers_ticket_id_user_id_pk" PRIMARY KEY("ticket_id","user_id")
);
--> statement-breakpoint
ALTER TABLE "app"."ticket_viewers" ADD CONSTRAINT "ticket_viewers_user_id_profiles_id_fk" FOREIGN KEY ("user_id") REFERENCES "app"."profiles"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "app"."ticket_viewers" ADD CONSTRAINT "ticket_viewers_ticket_id_organization_id_fk" FOREIGN KEY ("ticket_id","organization_id") REFERENCES "app"."tickets"("id","organization_id") ON DELETE cascade ON UPDATE no action;