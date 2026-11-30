ALTER TABLE "Tariff" ADD COLUMN IF NOT EXISTS "debtPerMinute" DECIMAL(12,2) NOT NULL DEFAULT 0;

-- Seed overdue rate from existing ticket price / duration where possible.
UPDATE "Tariff"
SET "debtPerMinute" = ROUND(("price" / "durationMinutes")::numeric, 2)
WHERE "durationMinutes" IS NOT NULL
  AND "durationMinutes" > 0
  AND "debtPerMinute" = 0;
