CREATE TABLE IF NOT EXISTS project_photos (
    photo_id SERIAL PRIMARY KEY,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE CASCADE,
    storage_key TEXT UNIQUE,
    caption VARCHAR(250),
    uploaded_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS project_photos_project_idx
    ON project_photos (project_id, uploaded_at, photo_id);
