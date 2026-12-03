BEGIN;

ALTER TABLE public.media_consent
    ADD COLUMN IF NOT EXISTS photo_expected BOOLEAN,
    ADD COLUMN IF NOT EXISTS photo_deleted_at TIMESTAMPTZ;

COMMIT;
