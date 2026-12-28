ALTER TABLE "ads" ADD COLUMN "text_hash" text;--> statement-breakpoint
CREATE INDEX "ads_live_text_hash_idx" ON "ads" USING btree ("text_hash") WHERE "ads"."closed_at" is null;