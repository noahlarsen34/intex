-- Add the two SR&C pilot businesses to the project catalog so the public
-- Businesses page can be managed through projects_businesses going forward.
-- Safe to rerun: projects are matched by their unique project_name.
INSERT INTO projects_businesses (
    pillar_id,
    project_name,
    project_start_date,
    self_sustaining_progress,
    project_is_published,
    project_public_description,
    project_public_status,
    project_location_name
)
SELECT
    pil.pillar_id,
    business.project_name,
    CURRENT_DATE,
    'In development',
    TRUE,
    business.description,
    'In development',
    business.location
FROM pillars AS pil
CROSS JOIN (VALUES
    (
        'Café and shave ice shop',
        'A women-led café and shave ice shop intended to create local jobs and practical experience in food service and business operations. SR&C is exploring a location outside the hotels; rent quotes and a financial forecast are in progress.',
        'Site under consideration'
    ),
    (
        'Farming and gardens',
        'A potential local enterprise producing poultry, pigs, and crops for nearby markets while building practical agricultural and business skills. Market demand and feasibility are being considered.',
        'Location not yet published'
    )
) AS business(project_name, description, location)
WHERE pil.pillar_name = 'Job Creation'
ON CONFLICT (project_name) DO UPDATE SET
    pillar_id = EXCLUDED.pillar_id,
    project_is_published = TRUE,
    project_public_description = EXCLUDED.project_public_description,
    project_public_status = EXCLUDED.project_public_status,
    project_location_name = EXCLUDED.project_location_name;
