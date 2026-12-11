CREATE TABLE "assistant_unanswered" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "assistant_unanswered_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"text" text NOT NULL,
	"hits" integer DEFAULT 1 NOT NULL,
	"status" text DEFAULT 'pendiente' NOT NULL,
	"resolved_kind" text,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL
);
--> statement-breakpoint
ALTER TABLE "assistant_unanswered" ENABLE ROW LEVEL SECURITY;--> statement-breakpoint
CREATE UNIQUE INDEX "assistant_unanswered_text_idx" ON "assistant_unanswered" USING btree ("text");--> statement-breakpoint
CREATE INDEX "assistant_unanswered_status_idx" ON "assistant_unanswered" USING btree ("status","hits");