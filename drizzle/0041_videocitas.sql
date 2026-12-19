CREATE TABLE "video_consent_log" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "video_consent_log_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"room_id" integer NOT NULL,
	"event" text NOT NULL,
	"side" text NOT NULL,
	"text_version" text NOT NULL,
	"guest_name" text,
	"recording_id" integer,
	"ip" text,
	"user_agent" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_consent_log" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "video_recording_parts" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "video_recording_parts_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"recording_id" integer NOT NULL,
	"seq" integer NOT NULL,
	"storage_key" text NOT NULL,
	"size_bytes" integer NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_recording_parts" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "video_recordings" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "video_recordings_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"room_id" integer NOT NULL,
	"matter_id" integer NOT NULL,
	"status" text DEFAULT 'grabando' NOT NULL,
	"part" integer DEFAULT 1 NOT NULL,
	"ext" text NOT NULL,
	"next_seq" integer DEFAULT 0 NOT NULL,
	"size_bytes" integer DEFAULT 0 NOT NULL,
	"consent_log_id" integer,
	"document_id" integer,
	"started_at" timestamp with time zone DEFAULT now() NOT NULL,
	"ended_at" timestamp with time zone
);
--> statement-breakpoint
ALTER TABLE "video_recordings" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "video_rooms" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "video_rooms_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"matter_id" integer NOT NULL,
	"created_by_id" integer,
	"title" text DEFAULT 'Cita en video' NOT NULL,
	"scheduled_at" timestamp with time zone,
	"token_hash" text NOT NULL,
	"link_expires_at" timestamp with time zone NOT NULL,
	"link_revoked_at" timestamp with time zone,
	"status" text DEFAULT 'abierta' NOT NULL,
	"guest_name" text,
	"guest_peer_id" text,
	"guest_seen_at" timestamp with time zone,
	"host_seen_at" timestamp with time zone,
	"consent_state" text DEFAULT 'ninguno' NOT NULL,
	"active_recording_id" integer,
	"started_at" timestamp with time zone,
	"ended_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "video_rooms_token_hash_unique" UNIQUE("token_hash")
);
--> statement-breakpoint
ALTER TABLE "video_rooms" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE TABLE "video_signals" (
	"id" bigint PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "video_signals_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 9223372036854775807 START WITH 1 CACHE 1),
	"room_id" integer NOT NULL,
	"side" text NOT NULL,
	"kind" text NOT NULL,
	"payload" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_signals" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_consent_log" ADD CONSTRAINT "video_consent_log_room_id_video_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."video_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_recording_parts" ADD CONSTRAINT "video_recording_parts_recording_id_video_recordings_id_fk" FOREIGN KEY ("recording_id") REFERENCES "public"."video_recordings"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_recordings" ADD CONSTRAINT "video_recordings_room_id_video_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."video_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_recordings" ADD CONSTRAINT "video_recordings_matter_id_matters_id_fk" FOREIGN KEY ("matter_id") REFERENCES "public"."matters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_recordings" ADD CONSTRAINT "video_recordings_document_id_documents_id_fk" FOREIGN KEY ("document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD CONSTRAINT "video_rooms_matter_id_matters_id_fk" FOREIGN KEY ("matter_id") REFERENCES "public"."matters"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD CONSTRAINT "video_rooms_created_by_id_users_id_fk" FOREIGN KEY ("created_by_id") REFERENCES "public"."users"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "video_signals" ADD CONSTRAINT "video_signals_room_id_video_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."video_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "video_consent_room_idx" ON "video_consent_log" USING btree ("room_id");--> statement-breakpoint
CREATE UNIQUE INDEX "video_recording_parts_uq" ON "video_recording_parts" USING btree ("recording_id","seq");--> statement-breakpoint
CREATE INDEX "video_recordings_room_idx" ON "video_recordings" USING btree ("room_id");--> statement-breakpoint
CREATE INDEX "video_rooms_matter_idx" ON "video_rooms" USING btree ("matter_id");--> statement-breakpoint
CREATE INDEX "video_signals_room_idx" ON "video_signals" USING btree ("room_id","id");--> statement-breakpoint
-- El rol «Abogado/a» de sistema puede hacer citas en video (el administrador ya tiene todos los permisos).
UPDATE "roles" SET "permissions" = array_append("permissions", 'videocitas.usar') WHERE "system_key" = 'abogado' AND NOT ('videocitas.usar' = ANY("permissions"));
