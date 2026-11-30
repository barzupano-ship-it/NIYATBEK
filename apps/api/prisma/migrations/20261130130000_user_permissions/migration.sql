ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "permissions" TEXT[] NOT NULL DEFAULT ARRAY[]::TEXT[];

UPDATE "User"
SET "permissions" = ARRAY['SELL','ACTIVE','TARIFFS','ACCOUNTING','ACCOUNTING_RESET','EMPLOYEES']
WHERE "role" = 'ADMIN';

UPDATE "User"
SET "permissions" = ARRAY['SELL','ACTIVE','ACCOUNTING']
WHERE "role" <> 'ADMIN'
  AND (cardinality("permissions") = 0);
