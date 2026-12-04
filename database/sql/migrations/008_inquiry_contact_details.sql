BEGIN;

-- Store the contact details supplied for each inquiry, including repeat email addresses.
-- Older inquiries continue to read the linked contact until their details are edited.
ALTER TABLE public.inquiries ADD COLUMN IF NOT EXISTS contact_details JSONB;

ALTER TABLE public.inquiries DROP CONSTRAINT IF EXISTS inquiries_inquiry_status_check;
UPDATE public.inquiries AS i
SET first_response_at = e.first_sent
FROM (
    SELECT inquiry_id, MIN(email_occurred_at) AS first_sent
    FROM public.inquiry_emails
    WHERE email_direction = 'outbound' AND email_logged_by IS NOT NULL
    GROUP BY inquiry_id
) AS e
WHERE i.inquiry_id = e.inquiry_id AND i.first_response_at IS NULL;

UPDATE public.inquiries SET inquiry_status =
    CASE WHEN first_response_at IS NULL THEN 'Pending' ELSE 'Contacted' END
WHERE inquiry_status = 'New';
ALTER TABLE public.inquiries ALTER COLUMN inquiry_status SET DEFAULT 'Pending';
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_inquiry_status_check
    CHECK (inquiry_status IN ('Pending', 'Contacted', 'In conversation', 'Partner/Donor', 'Closed'));

COMMIT;
