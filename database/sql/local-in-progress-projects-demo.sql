-- LOCAL DEVELOPMENT ONLY. Adds synthetic, published projects for testing the
-- impact map, project information pages, and in-progress cards on /our-work.
-- These records are not SR&C projects, locations, or impact claims.
-- Never run this seed against a shared or production database.
-- Requires setup.sql and add-public-impact-map.sql.
BEGIN;

WITH demo_projects (
    project_name, pillar_name, project_location_name, project_area,
    project_public_description, project_lat, project_lng
) AS (
    VALUES
      ('DEMO ONLY - Honiara Learning Centre', 'Education', 'DEMO - Honiara', 'Guadalcanal',
       'Synthetic test project for checking the Education card, map marker, and project information page. This is not an SR&C project or impact claim.', -9.4456::DECIMAL(9,6), 159.9729::DECIMAL(9,6)),
      ('DEMO ONLY - Auki Community Water Point', 'Basic Human Needs', 'DEMO - Auki', 'Malaita',
       'Synthetic test project for checking the Basic Human Needs card, map marker, and project information page. This is not an SR&C project or impact claim.', -8.7676::DECIMAL(9,6), 160.6978::DECIMAL(9,6)),
      ('DEMO ONLY - Kirakira Skills Workshop', 'Job Creation', 'DEMO - Kirakira', 'Makira-Ulawa',
       'Synthetic test project for checking the Job Creation card, map marker, and project information page. This is not an SR&C project or impact claim.', -10.4544::DECIMAL(9,6), 161.9205::DECIMAL(9,6))
)
INSERT INTO projects_businesses (
    pillar_id, project_name, project_start_date, self_sustaining_progress,
    project_is_published, project_public_description, project_location_name,
    project_area, project_public_status, project_lat, project_lng
)
SELECT pillars.pillar_id, demo.project_name, CURRENT_DATE, 'LOCAL DEMO ONLY',
    TRUE, demo.project_public_description, demo.project_location_name,
    demo.project_area, 'In Progress', demo.project_lat, demo.project_lng
FROM demo_projects AS demo
JOIN pillars ON pillars.pillar_name = demo.pillar_name
ON CONFLICT (project_name) DO UPDATE SET
    project_is_published = EXCLUDED.project_is_published,
    project_public_description = EXCLUDED.project_public_description,
    project_location_name = EXCLUDED.project_location_name,
    project_area = EXCLUDED.project_area,
    project_public_status = EXCLUDED.project_public_status,
    project_lat = EXCLUDED.project_lat,
    project_lng = EXCLUDED.project_lng;

COMMIT;
