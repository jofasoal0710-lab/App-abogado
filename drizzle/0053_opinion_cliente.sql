CREATE TABLE "matter_feedback" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "matter_feedback_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"matter_id" integer NOT NULL,
	"token_hash" text NOT NULL,
	"token_enc" text NOT NULL,
	"created_by_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"expires_at" timestamp with time zone NOT NULL,
	"rating" integer,
	"comment" text,
	"answered_at" timestamp with time zone,
	CONSTRAINT "matter_feedback_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "matter_feedback" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "matter_feedback" ADD CONSTRAINT "matter_feedback_matter_id_matters_id_fk" FOREIGN KEY ("matter_id") REFERENCES "public"."matters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matter_feedback" ADD CONSTRAINT "matter_feedback_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "matter_feedback_matter_idx" ON "matter_feedback" USING btree ("matter_id");