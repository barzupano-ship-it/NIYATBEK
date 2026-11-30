-- Allow the same card UID on multiple visits over time.
-- Only one ACTIVE visit per card is enforced in application code.
DROP INDEX IF EXISTS "Visit_cardUid_key";
