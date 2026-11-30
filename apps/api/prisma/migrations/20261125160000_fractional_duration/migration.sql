ALTER TABLE "Tariff"
  ALTER COLUMN "durationMinutes" TYPE DECIMAL(12,4)
  USING "durationMinutes"::DECIMAL(12,4);

ALTER TABLE "Tariff"
  ALTER COLUMN "debtPerMinute" TYPE DECIMAL(12,4)
  USING "debtPerMinute"::DECIMAL(12,4);

ALTER TABLE "Visit"
  ALTER COLUMN "plannedDurationMinutes" TYPE DECIMAL(12,4)
  USING "plannedDurationMinutes"::DECIMAL(12,4);

ALTER TABLE "VisitExtension"
  ALTER COLUMN "addedMinutes" TYPE DECIMAL(12,4)
  USING "addedMinutes"::DECIMAL(12,4);
