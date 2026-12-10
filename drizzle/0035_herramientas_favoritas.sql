ALTER TABLE "users" ADD COLUMN "tool_favorites" text[] DEFAULT '{}'::text[] NOT NULL;--> statement-breakpoint
ALTER TABLE "users" ADD COLUMN "tool_recent" text[] DEFAULT '{}'::text[] NOT NULL;