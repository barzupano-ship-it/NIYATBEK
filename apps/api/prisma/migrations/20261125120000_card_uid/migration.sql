ALTER TABLE "Visit" ADD COLUMN IF NOT EXISTS "cardUid" TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS "Visit_cardUid_key" ON "Visit"("cardUid");
CREATE INDEX IF NOT EXISTS "Visit_cardUid_idx" ON "Visit"("cardUid");
