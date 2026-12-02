BEGIN;
ALTER TABLE about_content_versions
    ADD COLUMN IF NOT EXISTS page_key TEXT NOT NULL DEFAULT 'about';
CREATE INDEX IF NOT EXISTS content_versions_page_version_idx
    ON about_content_versions (page_key, version_id DESC);
COMMIT;
