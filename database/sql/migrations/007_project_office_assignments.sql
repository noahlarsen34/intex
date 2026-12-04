-- Track office staff assignments separately from field worker assignments.
CREATE TABLE IF NOT EXISTS project_office_assignments (
    assignment_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE RESTRICT,
    assigned_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    unassigned_at TIMESTAMPTZ,
    CHECK (unassigned_at IS NULL OR unassigned_at >= assigned_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_project_office_assignment_active
    ON project_office_assignments (user_id, project_id)
    WHERE unassigned_at IS NULL;

CREATE INDEX IF NOT EXISTS project_office_assignments_project_idx
    ON project_office_assignments (project_id, user_id)
    WHERE unassigned_at IS NULL;
