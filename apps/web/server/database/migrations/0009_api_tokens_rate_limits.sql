CREATE TABLE "knit_api_token" (
	"id" text PRIMARY KEY NOT NULL,
	"user_id" text NOT NULL,
	"name" varchar(100) NOT NULL,
	"start" varchar(16) NOT NULL,
	"hash" varchar(64) NOT NULL,
	"permissions" jsonb,
	"expires_at" timestamp with time zone,
	"last_used_at" timestamp with time zone,
	"revoked_at" timestamp with time zone,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knit_api_token_hash_unique" UNIQUE("hash")
);
--> statement-breakpoint
CREATE TABLE "knit_rate_limit" (
	"key" text PRIMARY KEY NOT NULL,
	"count" integer DEFAULT 0 NOT NULL,
	"expires_at" timestamp with time zone NOT NULL
);
--> statement-breakpoint
ALTER TABLE "knit_api_token" ADD CONSTRAINT "knit_api_token_user_id_auth_user_id_fk" FOREIGN KEY ("user_id") REFERENCES "public"."auth_user"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "knit_api_token_user_id_idx" ON "knit_api_token" USING btree ("user_id");--> statement-breakpoint
CREATE INDEX "knit_rate_limit_expires_at_idx" ON "knit_rate_limit" USING btree ("expires_at");