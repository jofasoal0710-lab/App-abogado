CREATE TABLE "backup_restore_tests" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "backup_restore_tests_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"storage_key" text,
	"ok" boolean NOT NULL,
	"tables" integer,
	"rows" integer,
	"ms" integer,
	"error" text
);
--> statement-breakpoint
ALTER TABLE "backup_restore_tests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "summary_sent_at" timestamp with time zone;--> statement-breakpoint
CREATE INDEX "backup_restore_tests_at_idx" ON "backup_restore_tests" USING btree ("at");