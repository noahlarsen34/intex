CREATE TABLE IF NOT EXISTS about_content_versions (
    version_id SERIAL PRIMARY KEY,
    content JSONB NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('draft', 'published', 'restored')),
    author_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
