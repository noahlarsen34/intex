-- Add storage metadata for field photos; object bytes live outside PostgreSQL.
BEGIN;

ALTER TABLE media_consent
    ADD COLUMN IF NOT EXISTS storage_key TEXT,
    ADD COLUMN IF NOT EXISTS file_content_type VARCHAR(100),
    ADD COLUMN IF NOT EXISTS file_size_bytes INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS uq_media_consent_storage_key
    ON media_consent (storage_key)
    WHERE storage_key IS NOT NULL;

COMMIT;
