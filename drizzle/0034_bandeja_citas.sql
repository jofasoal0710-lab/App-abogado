CREATE TABLE "citation_tray_items" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "citation_tray_items_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"user_id" integer NOT NULL,
	"norm_key" text,
	"norm_name" text NOT NULL,
	"norm_number" text,
	"article" text,
	"note" text,
	"position" integer DEFAULT 0 NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "citation_tray_items" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "citation_tray_items" ADD CONSTRAINT "citation_tray_items_user_id_users_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "citation_tray_user_idx" ON "citation_tray_items" USING btree ("user_id","position");