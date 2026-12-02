-- Public map metadata is maintained by administrators. A project appears only
-- when it is published and its project-level location and public description
-- have been reviewed.
BEGIN;

ALTER TABLE projects_businesses
    ADD COLUMN IF NOT EXISTS project_public_description TEXT,
    ADD COLUMN IF NOT EXISTS project_location_name VARCHAR(180),
    ADD COLUMN IF NOT EXISTS project_area VARCHAR(100),
    ADD COLUMN IF NOT EXISTS project_public_status VARCHAR(40) NOT NULL DEFAULT 'In progress',
    ADD COLUMN IF NOT EXISTS project_lat DECIMAL(9, 6),
    ADD COLUMN IF NOT EXISTS project_lng DECIMAL(9, 6);

CREATE INDEX IF NOT EXISTS field_entries_approved_project_date_idx
    ON field_entries (project_id, entry_date DESC, submitted_at DESC)
    WHERE review_status = 'approved';

CREATE INDEX IF NOT EXISTS media_consent_active_entry_idx
    ON media_consent (entry_id, media_num)
    WHERE withdrawn_at IS NULL;

COMMIT;
