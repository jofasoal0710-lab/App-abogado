CREATE TABLE "video_comments" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "video_comments_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"room_id" integer NOT NULL,
	"at" timestamp with time zone DEFAULT now() NOT NULL,
	"doc_name" text,
	"page" integer,
	"body" text NOT NULL
);
--> statement-breakpoint
ALTER TABLE "video_comments" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
ALTER TABLE "video_comments" ADD CONSTRAINT "video_comments_room_id_video_rooms_id_fk" FOREIGN KEY ("room_id") REFERENCES "public"."video_rooms"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "video_comments_room_idx" ON "video_comments" USING btree ("room_id","id");