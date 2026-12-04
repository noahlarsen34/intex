-- LOCAL DEVELOPMENT ONLY. Creates one synthetic accountability document
-- request for previewing the admin response and attachment workflow.
-- Run after add-accountability-document-requests.sql has been applied.
-- Never run this synthetic data seed against a shared or production database.
BEGIN;

INSERT INTO accountability_document_requests (
    name, email, organization, requested, message, status
)
SELECT
    'Jordan Demo',
    'jordan.demo.request@srca.example',
    'DEMO ONLY - Community Learning Group',
    'Annual reports',
    'DEMO ONLY: We are reviewing potential community partners and would appreciate a copy of your latest annual report. If available, please also include a brief note about your current program priorities.',
    'new'
WHERE NOT EXISTS (
    SELECT 1
    FROM accountability_document_requests
    WHERE email = 'jordan.demo.request@srca.example'
      AND message LIKE 'DEMO ONLY:%'
);

COMMIT;
