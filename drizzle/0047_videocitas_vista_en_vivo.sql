ALTER TABLE "video_rooms" ADD COLUMN "live_view" jsonb;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "live_since" timestamp with time zone;