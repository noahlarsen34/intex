-- Store the consent decision and details without requiring a media URL.
-- Existing media_consent rows represent recorded consent, so preserve them as granted.
BEGIN;

ALTER TABLE media_consent
    ALTER COLUMN file_url DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS consent_given BOOLEAN;

UPDATE media_consent
SET consent_given = TRUE
WHERE consent_given IS NULL;

ALTER TABLE media_consent
    ALTER COLUMN consent_given SET NOT NULL,
    ALTER COLUMN consent_given DROP DEFAULT;

COMMIT;
