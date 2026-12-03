-- Sites are mapable locations that belong to a parent project.
BEGIN;

CREATE TABLE IF NOT EXISTS project_sites (
    site_id SERIAL PRIMARY KEY,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE CASCADE,
    site_name VARCHAR(150) NOT NULL,
    site_type VARCHAR(60) NOT NULL,
    location_name VARCHAR(180) NOT NULL,
    public_description TEXT NOT NULL,
    latitude DECIMAL(9, 6) NOT NULL CHECK (latitude BETWEEN -13 AND -4),
    longitude DECIMAL(9, 6) NOT NULL CHECK (longitude BETWEEN 154 AND 171),
    site_status VARCHAR(40) NOT NULL DEFAULT 'In progress',
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    source_entry_id INT UNIQUE REFERENCES field_entries(entry_id) ON DELETE SET NULL,
    created_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE field_entries
    ADD COLUMN IF NOT EXISTS site_id INT REFERENCES project_sites(site_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS project_sites_public_project_idx
    ON project_sites (project_id, site_name) WHERE is_published = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_project_sites_project_name
    ON project_sites (project_id, site_name);

CREATE INDEX IF NOT EXISTS field_entries_site_idx
    ON field_entries (site_id) WHERE site_id IS NOT NULL;

COMMIT;
