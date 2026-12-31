CREATE TABLE "demand_intakes" (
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
ALTER TABLE "demand_analyses" ADD COLUMN "counterclaim" jsonb;--> statement-breakpoint
ALTER TABLE "demand_analyses" ADD COLUMN "share_with_client" boolean DEFAULT false NOT NULL;--> statement-breakpoint
ALTER TABLE "demand_analyses" ADD COLUMN "client_answers" jsonb DEFAULT '{}'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "demand_intakes" ADD CONSTRAINT "demand_intakes_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "demand_intakes_user_idx" ON "demand_intakes" USING btree ("created_by_id");