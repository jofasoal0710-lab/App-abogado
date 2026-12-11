CREATE TABLE "matter_notifications" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "matter_notifications_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"matter_id" integer NOT NULL,
	"notified_on" date NOT NULL,
	"kind" text NOT NULL,
	"detail" text,
	"created_by_id" integer,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "matter_notifications" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "matters" ADD COLUMN "work_started_on" date;--> statement-breakpoint
ALTER TABLE "matters" ADD COLUMN "work_ended_on" date;--> statement-breakpoint
ALTER TABLE "matters" ADD COLUMN "monthly_salary_cents" bigint;--> statement-breakpoint
ALTER TABLE "matters" ADD COLUMN "alimony_cents" bigint;--> statement-breakpoint
ALTER TABLE "matter_notifications" ADD CONSTRAINT "matter_notifications_matter_id_matters_id_fk" FOREIGN KEY ("matter_id") REFERENCES "public"."matters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matter_notifications" ADD CONSTRAINT "matter_notifications_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "matter_notifications_matter_idx" ON "matter_notifications" USING btree ("matter_id","notified_on");