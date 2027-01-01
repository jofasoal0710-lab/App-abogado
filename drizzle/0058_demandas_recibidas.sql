CREATE TABLE IF NOT EXISTS "demand_intakes" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "demand_intakes_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"created_by_id" integer NOT NULL,
	"name" text NOT NULL,
	"mime_type" text,
	"size_bytes" integer,
	"storage_key" text,
	"text" text NOT NULL,
	"analysis" jsonb NOT NULL,
	"parties" jsonb NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "demand_intakes" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "demand_analyses" ADD COLUMN IF NOT EXISTS "counterclaim" jsonb;--> statement-breakpoint
ALTER TABLE "demand_analyses" ADD COLUMN IF NOT EXISTS "share_with_client" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "demand_analyses" ADD COLUMN IF NOT EXISTS "client_answers" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
DO $$ BEGIN
	IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'demand_intakes_created_by_id_users_id_fk') THEN
		ALTER TABLE "demand_intakes" ADD CONSTRAINT "demand_intakes_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;
	END IF;
END $$;--> statement-breakpoint
CREATE INDEX IF NOT EXISTS "demand_intakes_user_idx" ON "demand_intakes" USING btree ("created_by_id");