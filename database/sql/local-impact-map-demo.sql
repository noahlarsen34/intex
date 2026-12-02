-- LOCAL DEVELOPMENT ONLY. This creates clearly labeled synthetic projects and
-- approved demo metrics so the public map can be checked end-to-end. Never run
-- this seed against a shared or production database.
-- Run local-test-accounts.sql first so the demo report has recorder/reviewer IDs.
BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE email = 'field.test@srca.example') THEN
        RAISE EXCEPTION 'Run database/sql/local-test-accounts.sql first (Field Worker test account is missing).';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM users WHERE email = 'admin.test@srca.example') THEN
        RAISE EXCEPTION 'Run database/sql/local-test-accounts.sql first (Admin test account is missing).';
    END IF;
END;
$$;

WITH demo_projects (
    project_name, pillar_name, project_location_name, project_area, project_public_description,
    project_public_status, project_lat, project_lng, people_served, employees_count
) AS (
    VALUES
      ('DEMO ONLY - Honiara map test', 'Basic Human Needs', 'Test pin near Honiara (not an SR&C project)', 'Honiara',
       'Synthetic local test record for checking the Google Maps marker and project details. This is not an SR&C project or impact claim.',
       'Demo only', -9.400000::DECIMAL(9,6), 160.000000::DECIMAL(9,6), 12, 2),
      ('DEMO ONLY - Malaita map test', 'Education', 'Test pin near Malaita (not an SR&C project)', 'Malaita',
       'Synthetic local test record for checking a second map marker and approved metrics. This is not an SR&C project or impact claim.',
       'Demo only', -8.700000::DECIMAL(9,6), 160.700000::DECIMAL(9,6), 24, 1),
      ('DEMO ONLY - Makira map test', 'Job Creation', 'Test pin near Makira (not an SR&C project)', 'Makira',
       'Synthetic local test record for checking a third map marker and project selection. This is not an SR&C project or impact claim.',
       'Demo only', -10.400000::DECIMAL(9,6), 161.900000::DECIMAL(9,6), 8, 3)
), saved_projects AS (
    INSERT INTO projects_businesses (
        pillar_id, project_name, project_start_date, self_sustaining_progress,
        project_is_published, project_public_description, project_location_name, project_area,
        project_public_status, project_lat, project_lng
    )
    SELECT
        pillars.pillar_id, demo.project_name, CURRENT_DATE, 'LOCAL DEMO ONLY',
        TRUE, demo.project_public_description, demo.project_location_name, demo.project_area,
        demo.project_public_status, demo.project_lat, demo.project_lng
    FROM demo_projects AS demo
    JOIN pillars ON pillars.pillar_name = demo.pillar_name
    ON CONFLICT (project_name) DO UPDATE SET
        project_is_published = EXCLUDED.project_is_published,
        project_public_description = EXCLUDED.project_public_description,
        project_location_name = EXCLUDED.project_location_name,
        project_area = EXCLUDED.project_area,
        project_public_status = EXCLUDED.project_public_status,
        project_lat = EXCLUDED.project_lat,
        project_lng = EXCLUDED.project_lng
    RETURNING project_id, project_name
)
INSERT INTO field_entries (
    project_id, recorded_by_user_id, reviewed_by_user_id, entry_type,
    entry_date, people_served, employees_count, field_note, review_status
)
SELECT
    project.project_id, field_user.user_id, admin_user.user_id, 'visit',
    CURRENT_DATE, demo.people_served, demo.employees_count,
    'LOCAL DEMO ONLY - synthetic test values; not a real field report.', 'approved'
FROM saved_projects AS project
JOIN demo_projects AS demo ON demo.project_name = project.project_name
CROSS JOIN users AS field_user
CROSS JOIN users AS admin_user
WHERE field_user.email = 'field.test@srca.example'
  AND admin_user.email = 'admin.test@srca.example'
  AND NOT EXISTS (
      SELECT 1
      FROM field_entries AS existing
      WHERE existing.project_id = project.project_id
        AND existing.field_note = 'LOCAL DEMO ONLY - synthetic test values; not a real field report.'
  );

COMMIT;
