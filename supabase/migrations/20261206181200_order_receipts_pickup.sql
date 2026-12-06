ALTER TABLE public."Order"
  ADD COLUMN IF NOT EXISTS "checkoutEmail" text,
  ADD COLUMN IF NOT EXISTS "carrierStatus" text,
  ADD COLUMN IF NOT EXISTS "carrierCheckedAt" timestamp(3),
  ADD COLUMN IF NOT EXISTS "pickupState" text,
  ADD COLUMN IF NOT EXISTS "pickupDate" text,
  ADD COLUMN IF NOT EXISTS "pickupReference" text;
