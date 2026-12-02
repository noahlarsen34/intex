-- Additive, repeatable upgrade for databases created before field sync support.
BEGIN;

CREATE TABLE IF NOT EXISTS field_project_assignments (
    assignment_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE RESTRICT,
    assigned_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    unassigned_at TIMESTAMPTZ,
    CHECK (unassigned_at IS NULL OR unassigned_at >= assigned_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_field_project_assignment_active
    ON field_project_assignments (user_id, project_id)
    WHERE unassigned_at IS NULL;

ALTER TABLE field_entries
    ADD COLUMN IF NOT EXISTS client_submission_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS uq_field_entries_client_submission_id
    ON field_entries (client_submission_id)
    WHERE client_submission_id IS NOT NULL;

COMMIT;
