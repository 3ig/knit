CREATE TABLE "admin_log_entry" (
	"id" serial PRIMARY KEY NOT NULL,
	"action_time" timestamp with time zone DEFAULT now() NOT NULL,
	"user_id" text,
	"model" varchar(100) NOT NULL,
	"object_id" text NOT NULL,
	"object_repr" varchar(200) NOT NULL,
	"action_flag" text NOT NULL,
	"change_message" jsonb
);
--> statement-breakpoint
CREATE TABLE "blog_post_tag" (
	"id" serial PRIMARY KEY NOT NULL,
	"post_id" integer NOT NULL,
	"tag_id" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "blog_tag" (
	"id" serial PRIMARY KEY NOT NULL,
	"name" varchar(60) NOT NULL,
	CONSTRAINT "blog_tag_name_unique" UNIQUE("name")
);
--> statement-breakpoint
ALTER TABLE "admin_log_entry" ADD CONSTRAINT "admin_log_entry_user_id_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user"("id") ON DELETE set null ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blog_post_tag" ADD CONSTRAINT "blog_post_tag_post_id_blog_post_id_fk" FOREIGN KEY ("post_id") REFERENCES "public"."blog_post"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "blog_post_tag" ADD CONSTRAINT "blog_post_tag_tag_id_blog_tag_id_fk" FOREIGN KEY ("tag_id") REFERENCES "public"."blog_tag"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "admin_log_entry_object_idx" ON "admin_log_entry" USING btree ("model","object_id");--> statement-breakpoint
CREATE INDEX "admin_log_entry_action_time_idx" ON "admin_log_entry" USING btree ("action_time");--> statement-breakpoint
CREATE UNIQUE INDEX "blog_post_tag_post_tag_idx" ON "blog_post_tag" USING btree ("post_id","tag_id");