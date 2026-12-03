-- Adds persistent review decisions and consent details for field submissions.
-- Run once against the database configured by DATABASE_URL.
BEGIN;

ALTER TABLE field_entries
    ADD COLUMN IF NOT EXISTS review_note TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

ALTER TABLE media_consent
    ALTER COLUMN file_url DROP NOT NULL;

ALTER TABLE media_consent
    ADD COLUMN IF NOT EXISTS consent_scope VARCHAR(120) NOT NULL DEFAULT 'Public story and photo';

ALTER TABLE field_entries DROP CONSTRAINT IF EXISTS field_entries_review_status_check;
ALTER TABLE field_entries ADD CONSTRAINT field_entries_review_status_check
    CHECK (review_status IN ('pending', 'approved', 'rejected', 'changes_requested', 'withdrawn'));

CREATE INDEX IF NOT EXISTS field_entries_review_queue_idx
    ON field_entries (review_status, submitted_at DESC);

COMMIT;
