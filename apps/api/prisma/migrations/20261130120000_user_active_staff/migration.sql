ALTER TABLE "User" ADD COLUMN IF NOT EXISTS "active" BOOLEAN NOT NULL DEFAULT true;

-- Keep the seeded owner as admin; new users default to STAFF in the schema.
UPDATE "User" SET "role" = 'ADMIN' WHERE "email" = 'admin@smartpark.local';
