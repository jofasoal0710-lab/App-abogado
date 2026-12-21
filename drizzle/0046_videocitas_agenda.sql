ALTER TABLE "video_rooms" ADD COLUMN "duration_minutes" integer DEFAULT 30 NOT NULL;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "link_opens_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "event_id" integer;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "guest_confirmation" text DEFAULT 'pendiente' NOT NULL;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "guest_confirmed_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "guest_note" text;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "reminder_day_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "reminder_hour_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "notes" text;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "mute_guest_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "time_entry_id" integer;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD CONSTRAINT "video_rooms_event_id_events_id_fk" FOREIGN KEY ("event_id") REFERENCES "public"."events"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD CONSTRAINT "video_rooms_time_entry_id_time_entries_id_fk" FOREIGN KEY ("time_entry_id") REFERENCES "public"."time_entries"("id") ON DELETE set null ON UPDATE no action;