ALTER TYPE "public"."access_action" ADD VALUE 'solicitud';--> statement-breakpoint
ALTER TYPE "public"."access_action" ADD VALUE 'solicitud_aprobada';--> statement-breakpoint
ALTER TYPE "public"."access_action" ADD VALUE 'solicitud_rechazada';--> statement-breakpoint
ALTER TYPE "public"."access_action" ADD VALUE 'solicitud_revocada';--> statement-breakpoint
CREATE TABLE "matter_access_requests" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "matter_access_requests_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"matter_id" integer NOT NULL,
	"requester_id" integer NOT NULL,
	"owner_id" integer,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"message" text,
	"decided_by_id" integer,
	"decided_at" timestamp with time zone,
	"expires_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "matter_access_requests" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "matter_access_requests" ADD CONSTRAINT "matter_access_requests_matter_id_matters_id_fk" FOREIGN KEY ("matter_id") REFERENCES "public"."matters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matter_access_requests" ADD CONSTRAINT "matter_access_requests_requester_id_users_id_fk" FOREIGN KEY ("requester_id") REFERENCES "public"."users"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matter_access_requests" ADD CONSTRAINT "matter_access_requests_owner_id_users_id_fk" FOREIGN KEY ("owner_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "matter_access_requests" ADD CONSTRAINT "matter_access_requests_decided_by_id_users_id_fk" FOREIGN KEY ("decided_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "matter_access_requests_matter_idx" ON "matter_access_requests" USING btree ("matter_id","requester_id");--> statement-breakpoint
CREATE INDEX "matter_access_requests_owner_idx" ON "matter_access_requests" USING btree ("owner_id","status");--> statement-breakpoint
CREATE UNIQUE INDEX "matter_access_requests_one_pending_idx" ON "matter_access_requests" USING btree ("matter_id","requester_id") WHERE "matter_access_requests"."status" = 'pendiente';
