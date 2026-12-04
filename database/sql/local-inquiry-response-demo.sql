-- LOCAL DEVELOPMENT ONLY. Creates one synthetic donor inquiry for previewing
-- the inquiry review page and its editable email response template.
-- Run after setup.sql and the CRM/inquiry migrations have been applied.
-- Never run this synthetic data seed against a shared or production database.
BEGIN;

WITH demo_contact AS (
    INSERT INTO contacts (
        contact_first, contact_last, contact_email, phone, organization,
        org_role, country_state
    ) VALUES (
        'Alex', 'Demo', 'alex.demo.inquiry@srca.example', '+677 700 0000',
        'DEMO ONLY - Community Giving Group', 'Community partnerships', 'Honiara, Guadalcanal'
    )
    ON CONFLICT (contact_email) DO UPDATE SET
        contact_first = EXCLUDED.contact_first,
        contact_last = EXCLUDED.contact_last,
        organization = EXCLUDED.organization,
        org_role = EXCLUDED.org_role,
        country_state = EXCLUDED.country_state
    RETURNING contact_id
)
INSERT INTO inquiries (
    contact_id, inquiry_type, giving_range, message, source_page,
    inquiry_status, triage_pillar, triage_value, triage_spam,
    ai_triage_status, triage_review_status
)
SELECT contact_id, 'Donor', '$500–$1,000',
    'DEMO ONLY: Our community giving group is interested in learning how we could support SR&C’s education and basic needs work. Could you share more about current priorities and ways a small group of local donors might get involved? We would also be interested in arranging a short introductory conversation.',
    '/local-demo', 'Pending', 'Education', 'Medium', FALSE,
    'unavailable', 'approved'
FROM demo_contact
WHERE NOT EXISTS (
    SELECT 1 FROM inquiries
    WHERE contact_id = demo_contact.contact_id
      AND source_page = '/local-demo'
      AND message LIKE 'DEMO ONLY:%'
);

COMMIT;
