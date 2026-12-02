CREATE TABLE "knit_history" (
	"id" serial PRIMARY KEY NOT NULL,
	"time" timestamp with time zone DEFAULT now() NOT NULL,
	"table" varchar(100) NOT NULL,
	"object_id" text NOT NULL,
	"action" text NOT NULL,
	"user_id" text,
	"changes" jsonb NOT NULL,
	"request_id" varchar(100)
);
--> statement-breakpoint
ALTER TABLE "blog_post" DROP CONSTRAINT "blog_post_slug_unique";--> statement-breakpoint
ALTER TABLE "blog_post" ADD COLUMN "deleted_at" timestamp with time zone;--> statement-breakpoint
ALTER TABLE "blog_post" ADD COLUMN "search" "tsvector" GENERATED ALWAYS AS (setweight(to_tsvector('english', coalesce("title"::text, '')), 'A') || setweight(to_tsvector('english', coalesce("body"::text, '')), 'B')) STORED;--> statement-breakpoint
ALTER TABLE "knit_history" ADD CONSTRAINT "knit_history_user_id_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "knit_history_object_idx" ON "knit_history" USING btree ("table","object_id");--> statement-breakpoint
CREATE INDEX "knit_history_time_idx" ON "knit_history" USING btree ("time");--> statement-breakpoint
CREATE UNIQUE INDEX "blog_post_slug_live_idx" ON "blog_post" USING btree ("slug") WHERE deleted_at is null;--> statement-breakpoint
CREATE INDEX "blog_post_search_idx" ON "blog_post" USING gin ("search");