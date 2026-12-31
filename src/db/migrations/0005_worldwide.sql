ALTER TYPE "public"."source" ADD VALUE 'lever';--> statement-breakpoint
CREATE TABLE "hn_quarters" (
	"quarter" text NOT NULL,
	"skill_slug" text NOT NULL,
	"ads" integer NOT NULL,
	CONSTRAINT "hn_quarters_quarter_skill_slug_pk" PRIMARY KEY("quarter","skill_slug")
);
--> statement-breakpoint
CREATE TABLE "hn_totals" (
	"quarter" text PRIMARY KEY NOT NULL,
	"threads" integer NOT NULL,
	"ads" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "live_ads" (
	"ad_id" text PRIMARY KEY NOT NULL,
	"locations" jsonb NOT NULL,
	"regions" text[] NOT NULL,
	"workplace" "workplace" NOT NULL,
	"copies" integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE "live_window" (
	"id" integer PRIMARY KEY DEFAULT 1 NOT NULL,
	"days" integer NOT NULL,
	"since" timestamp with time zone NOT NULL,
	"until" timestamp with time zone NOT NULL,
	"ads" integer NOT NULL,
	"computed_at" timestamp with time zone NOT NULL,
	CONSTRAINT "live_window_one_row" CHECK ("live_window"."id" = 1)
);
--> statement-breakpoint
ALTER TABLE "ads" ADD COLUMN "locations" jsonb DEFAULT '[]'::jsonb NOT NULL;--> statement-breakpoint
ALTER TABLE "hn_quarters" ADD CONSTRAINT "hn_quarters_skill_slug_skills_slug_fk" FOREIGN KEY ("skill_slug") REFERENCES "public"."skills"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "live_ads" ADD CONSTRAINT "live_ads_ad_id_ads_id_fk" FOREIGN KEY ("ad_id") REFERENCES "public"."ads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "hn_quarters_skill_idx" ON "hn_quarters" USING btree ("skill_slug","quarter");--> statement-breakpoint
CREATE INDEX "live_ads_regions_idx" ON "live_ads" USING gin ("regions");