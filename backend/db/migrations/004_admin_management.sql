-- HF-90 Administrator APIs.
--
-- users.is_active: administrators can deactivate an account. A deactivated
-- user cannot log in, and their sessions are deleted when they are deactivated.
-- Existing accounts stay active.
--
-- shop_registrations.rejection_reason / reviewed_by: the reason an
-- administrator gave for rejecting a registration, and who reviewed it.

ALTER TABLE users ADD COLUMN IF NOT EXISTS is_active BOOLEAN NOT NULL DEFAULT TRUE;
ALTER TABLE users ADD COLUMN IF NOT EXISTS deactivated_at TIMESTAMPTZ;

ALTER TABLE shop_registrations ADD COLUMN IF NOT EXISTS rejection_reason TEXT;
ALTER TABLE shop_registrations ADD COLUMN IF NOT EXISTS reviewed_by BIGINT REFERENCES users(id) ON DELETE SET NULL;
ALTER TABLE shop_registrations ADD CONSTRAINT shop_registrations_rejection_reason_length
  CHECK (rejection_reason IS NULL OR char_length(rejection_reason) <= 500);

CREATE INDEX IF NOT EXISTS users_created_at_idx ON users (created_at DESC, id DESC);
CREATE INDEX IF NOT EXISTS shop_registrations_status_submitted_idx
  ON shop_registrations (status, submitted_at DESC, id DESC);
