-- Adds server-backed field submission and review workflow support.
-- Run once against the same database configured by DATABASE_URL.
BEGIN;

ALTER TABLE field_entries
    ADD COLUMN IF NOT EXISTS client_submission_id VARCHAR(100),
    ADD COLUMN IF NOT EXISTS review_note TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

CREATE UNIQUE INDEX IF NOT EXISTS field_entries_client_submission_id_uidx
    ON field_entries (client_submission_id)
    WHERE client_submission_id IS NOT NULL;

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
