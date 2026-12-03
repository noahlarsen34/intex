-- Reusable central locations shared by multiple projects.
BEGIN;

CREATE TABLE IF NOT EXISTS project_hubs (
    hub_id SERIAL PRIMARY KEY,
    hub_name VARCHAR(150) NOT NULL UNIQUE,
    location_name VARCHAR(180) NOT NULL,
    area VARCHAR(100),
    latitude DECIMAL(9, 6) NOT NULL CHECK (latitude BETWEEN -13 AND -4),
    longitude DECIMAL(9, 6) NOT NULL CHECK (longitude BETWEEN 154 AND 171),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE projects_businesses
    ADD COLUMN IF NOT EXISTS hub_id INT REFERENCES project_hubs(hub_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS projects_businesses_hub_idx ON projects_businesses (hub_id);

COMMIT;
