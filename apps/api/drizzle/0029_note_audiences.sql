CREATE TYPE "public"."note_audience" AS ENUM('all', 'leaders', 'band');--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "audience" "note_audience" DEFAULT 'all' NOT NULL;--> statement-breakpoint
ALTER TABLE "notifications" ADD COLUMN "band_id" uuid;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_band_id_bands_id_fk" FOREIGN KEY ("band_id") REFERENCES "public"."bands"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "notifications" ADD CONSTRAINT "notifications_band_audience" CHECK (("notifications"."audience" = 'band') = ("notifications"."band_id" is not null));