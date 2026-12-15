ALTER TABLE "app"."profiles" DROP CONSTRAINT "profiles_role_check";--> statement-breakpoint
ALTER TABLE "app"."profiles" DROP COLUMN "role";--> statement-breakpoint
ALTER TABLE "app"."profiles" DROP COLUMN "ban_reason";