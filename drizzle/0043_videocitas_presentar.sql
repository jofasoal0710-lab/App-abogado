ALTER TABLE "video_rooms" ADD COLUMN "presenting_document_id" integer;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "presenting_page" integer DEFAULT 1 NOT NULL;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD COLUMN "presenting_since" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "video_rooms" ADD CONSTRAINT "video_rooms_presenting_document_id_documents_id_fk" FOREIGN KEY ("presenting_document_id") REFERENCES "public"."documents"("id") ON DELETE set null ON UPDATE no action;