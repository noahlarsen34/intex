-- LOCAL DEVELOPMENT ONLY. Creates sample reusable hubs and WASH station sites.
-- Run after setup.sql and migrations 001 through 006, and add-public-impact-map.sql.
-- Never run this synthetic data seed against a shared or production database.
BEGIN;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM users WHERE email = 'admin.test@srca.example' AND is_active = TRUE) THEN
        RAISE EXCEPTION 'Run database/sql/local-test-accounts.sql first (Admin test account is missing).';
    END IF;
END;
$$;

INSERT INTO project_hubs (
    hub_name, location_name, area, latitude, longitude, is_active, created_by_user_id
)
SELECT demo.hub_name, demo.location_name, demo.area, demo.latitude, demo.longitude, TRUE, admin.user_id
FROM (VALUES
    ('DEMO ONLY - Honiara Hub', 'Honiara', 'Guadalcanal', -9.4456::DECIMAL(9,6), 159.9729::DECIMAL(9,6)),
    ('DEMO ONLY - Auki Hub', 'Auki', 'Malaita', -8.7676::DECIMAL(9,6), 160.6978::DECIMAL(9,6)),
    ('DEMO ONLY - Kirakira Hub', 'Kirakira', 'Makira-Ulawa', -10.4544::DECIMAL(9,6), 161.9205::DECIMAL(9,6))
) AS demo(hub_name, location_name, area, latitude, longitude)
CROSS JOIN users AS admin
WHERE admin.email = 'admin.test@srca.example'
ON CONFLICT (hub_name) DO UPDATE SET
    location_name = EXCLUDED.location_name,
    area = EXCLUDED.area,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude,
    is_active = TRUE;

WITH saved_project AS (
    INSERT INTO projects_businesses (
        pillar_id, hub_id, project_name, project_start_date, self_sustaining_progress,
        project_is_published, project_public_description, project_location_name,
        project_area, project_public_status, project_lat, project_lng
    )
    SELECT pillars.pillar_id, hubs.hub_id, 'DEMO ONLY - Malaita WASH Expansion', CURRENT_DATE,
        'Local synthetic demo', TRUE,
        'Synthetic test project for checking a reusable hub and multiple map sites. This is not a real SR&C project or impact claim.',
        hubs.location_name, hubs.area, 'Demo only', hubs.latitude, hubs.longitude
    FROM pillars
    JOIN project_hubs AS hubs ON hubs.hub_name = 'DEMO ONLY - Auki Hub'
    WHERE pillars.pillar_name = 'Basic Human Needs'
    ON CONFLICT (project_name) DO UPDATE SET
        pillar_id = EXCLUDED.pillar_id,
        hub_id = EXCLUDED.hub_id,
        project_is_published = TRUE,
        project_public_description = EXCLUDED.project_public_description,
        project_location_name = EXCLUDED.project_location_name,
        project_area = EXCLUDED.project_area,
        project_public_status = EXCLUDED.project_public_status,
        project_lat = EXCLUDED.project_lat,
        project_lng = EXCLUDED.project_lng
    RETURNING project_id
), demo_sites(site_name, site_type, location_name, public_description, latitude, longitude) AS (
    VALUES
      ('DEMO ONLY - Auki Market WASH Station', 'WASH Station', 'Auki Market, Malaita', 'Synthetic map site for testing a WASH station pin. Not a real SR&C service location.', -8.7670::DECIMAL(9,6), 160.6960::DECIMAL(9,6)),
      ('DEMO ONLY - Aligegeo Community WASH Station', 'WASH Station', 'Aligegeo, Malaita', 'Synthetic map site for testing a second station under the same project. Not a real SR&C service location.', -8.7550::DECIMAL(9,6), 160.7100::DECIMAL(9,6)),
      ('DEMO ONLY - Fiu Village WASH Station', 'WASH Station', 'Fiu, Malaita', 'Synthetic map site for testing a third station under the same project. Not a real SR&C service location.', -8.7900::DECIMAL(9,6), 160.6800::DECIMAL(9,6))
)
INSERT INTO project_sites (
    project_id, site_name, site_type, location_name, public_description,
    latitude, longitude, site_status, is_published, created_by_user_id
)
SELECT project.project_id, site.site_name, site.site_type, site.location_name,
    site.public_description, site.latitude, site.longitude, 'Demo only', TRUE, admin.user_id
FROM saved_project AS project
CROSS JOIN demo_sites AS site
CROSS JOIN users AS admin
WHERE admin.email = 'admin.test@srca.example'
ON CONFLICT (project_id, site_name) DO UPDATE SET
    site_type = EXCLUDED.site_type,
    location_name = EXCLUDED.location_name,
    public_description = EXCLUDED.public_description,
    latitude = EXCLUDED.latitude,
    longitude = EXCLUDED.longitude,
    site_status = EXCLUDED.site_status,
    is_published = TRUE;

COMMIT;
