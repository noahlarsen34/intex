BEGIN;

ALTER TABLE inquiries
    ADD COLUMN IF NOT EXISTS university_brief_id VARCHAR(32);

CREATE INDEX IF NOT EXISTS inquiries_university_brief_idx
    ON inquiries (university_brief_id, inquiry_status)
    WHERE university_brief_id IS NOT NULL;

COMMIT;
