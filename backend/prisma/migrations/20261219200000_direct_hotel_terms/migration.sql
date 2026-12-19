-- Keep the scope of the agreed grid separate from manually managed tariffs.
ALTER TABLE "rate_plan" ADD COLUMN "channel_terms" JSONB;
