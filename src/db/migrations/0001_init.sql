CREATE TYPE "public"."ingest_status" AS ENUM('ok', 'partial', 'failed');--> statement-breakpoint
CREATE TYPE "public"."requirement" AS ENUM('required', 'preferred', 'unknown');--> statement-breakpoint
CREATE TYPE "public"."skill_category" AS ENUM('languages', 'frontend', 'backend', 'data', 'databases', 'cloud', 'devops', 'mobile', 'testing', 'ai-ml', 'security', 'tools');--> statement-breakpoint
CREATE TYPE "public"."source" AS ENUM('platsbanken', 'greenhouse', 'ashby');--> statement-breakpoint
CREATE TYPE "public"."trend_status" AS ENUM('ok', 'gap', 'partial');--> statement-breakpoint
CREATE TYPE "public"."workplace" AS ENUM('onsite', 'hybrid', 'remote', 'unknown');--> statement-breakpoint
CREATE TABLE "ad_skills" (
	"ad_id" text NOT NULL,
	"skill_slug" text NOT NULL,
	"requirement" "requirement" NOT NULL,
	"snippet" text NOT NULL,
	CONSTRAINT "ad_skills_ad_id_skill_slug_pk" PRIMARY KEY("ad_id","skill_slug")
);
--> statement-breakpoint
CREATE TABLE "ads" (
	"id" text PRIMARY KEY NOT NULL,
	"source" "source" NOT NULL,
	"external_id" text NOT NULL,
	"board" text NOT NULL,
	"title" text NOT NULL,
	"company" text NOT NULL,
	"city" text,
	"region" text,
	"country" text,
	"workplace" "workplace" DEFAULT 'unknown' NOT NULL,
	"language" text,
	"url" text NOT NULL,
	"published_at" timestamp with time zone,
	"first_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"last_seen_at" timestamp with time zone DEFAULT now() NOT NULL,
	"closed_at" timestamp with time zone,
	"content_hash" text NOT NULL,
	"extractor_version" integer NOT NULL,
	CONSTRAINT "ads_id_matches" CHECK ("ads"."id" = "ads"."source"::text || ':' || "ads"."external_id")
);
--> statement-breakpoint
CREATE TABLE "ingest_runs" (
	"id" integer PRIMARY KEY GENERATED ALWAYS AS IDENTITY (sequence name "ingest_runs_id_seq" INCREMENT BY 1 MINVALUE 1 MAXVALUE 2147483647 START WITH 1 CACHE 1),
	"source" "source" NOT NULL,
	"board" text NOT NULL,
	"started_at" timestamp with time zone NOT NULL,
	"finished_at" timestamp with time zone,
	"status" "ingest_status" NOT NULL,
	"api_total" integer,
	"fetched" integer DEFAULT 0 NOT NULL,
	"inserted" integer DEFAULT 0 NOT NULL,
	"updated" integer DEFAULT 0 NOT NULL,
	"closed" integer DEFAULT 0 NOT NULL,
	"error" text
);
--> statement-breakpoint
CREATE TABLE "rate_buckets" (
	"key" text NOT NULL,
	"window_start" timestamp with time zone NOT NULL,
	"count" integer NOT NULL,
	CONSTRAINT "rate_buckets_key_window_start_pk" PRIMARY KEY("key","window_start")
);
--> statement-breakpoint
CREATE TABLE "reports" (
	"id" text PRIMARY KEY NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	"payload" jsonb NOT NULL
);
--> statement-breakpoint
CREATE TABLE "saved_ads" (
	"visitor_id" uuid NOT NULL,
	"ad_id" text NOT NULL,
	"created_at" timestamp with time zone DEFAULT now() NOT NULL,
	CONSTRAINT "saved_ads_visitor_id_ad_id_pk" PRIMARY KEY("visitor_id","ad_id")
);
--> statement-breakpoint
CREATE TABLE "skills" (
	"slug" text PRIMARY KEY NOT NULL,
	"name" text NOT NULL,
	"category" "skill_category" NOT NULL
);
--> statement-breakpoint
CREATE TABLE "trend_months" (
	"month" text NOT NULL,
	"skill_slug" text NOT NULL,
	"ads" integer NOT NULL,
	CONSTRAINT "trend_months_month_skill_slug_pk" PRIMARY KEY("month","skill_slug")
);
--> statement-breakpoint
CREATE TABLE "trend_totals" (
	"month" text PRIMARY KEY NOT NULL,
	"total_ads" integer NOT NULL,
	"status" "trend_status" NOT NULL
);
--> statement-breakpoint
ALTER TABLE "ad_skills" ADD CONSTRAINT "ad_skills_ad_id_ads_id_fk" FOREIGN KEY ("ad_id") REFERENCES "public"."ads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "ad_skills" ADD CONSTRAINT "ad_skills_skill_slug_skills_slug_fk" FOREIGN KEY ("skill_slug") REFERENCES "public"."skills"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "saved_ads" ADD CONSTRAINT "saved_ads_ad_id_ads_id_fk" FOREIGN KEY ("ad_id") REFERENCES "public"."ads"("id") ON DELETE cascade ON UPDATE no action;--> statement-breakpoint
ALTER TABLE "trend_months" ADD CONSTRAINT "trend_months_skill_slug_skills_slug_fk" FOREIGN KEY ("skill_slug") REFERENCES "public"."skills"("slug") ON DELETE no action ON UPDATE no action;--> statement-breakpoint
CREATE INDEX "ad_skills_skill_idx" ON "ad_skills" USING btree ("skill_slug","ad_id");--> statement-breakpoint
CREATE INDEX "ads_live_newest_idx" ON "ads" USING btree ("published_at" DESC NULLS LAST,"id") WHERE "ads"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "ads_live_board_idx" ON "ads" USING btree ("source","board") WHERE "ads"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "ads_live_country_idx" ON "ads" USING btree ("country") WHERE "ads"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "ads_live_workplace_idx" ON "ads" USING btree ("workplace") WHERE "ads"."closed_at" is null;--> statement-breakpoint
CREATE INDEX "ads_title_trgm_idx" ON "ads" USING gin ("title" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "ads_company_trgm_idx" ON "ads" USING gin ("company" gin_trgm_ops);--> statement-breakpoint
CREATE INDEX "ingest_runs_board_idx" ON "ingest_runs" USING btree ("source","board","started_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "rate_buckets_window_idx" ON "rate_buckets" USING btree ("window_start");--> statement-breakpoint
CREATE INDEX "saved_ads_recent_idx" ON "saved_ads" USING btree ("visitor_id","created_at" DESC NULLS LAST);--> statement-breakpoint
CREATE INDEX "trend_months_skill_idx" ON "trend_months" USING btree ("skill_slug","month");