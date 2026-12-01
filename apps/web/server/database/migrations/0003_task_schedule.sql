CREATE TABLE "knit_task_schedule" (
	"name" text NOT NULL,
	"run_at" timestamp with time zone NOT NULL,
	"claimed_by" text,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "knit_task_schedule_name_run_at_pk" PRIMARY KEY("name","run_at")
);
--> statement-breakpoint
CREATE INDEX "knit_task_schedule_run_at_idx" ON "knit_task_schedule" USING btree ("run_at");