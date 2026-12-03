BEGIN;

ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS first_response_at TIMESTAMPTZ;
ALTER TABLE inquiries ADD COLUMN IF NOT EXISTS follow_up_on DATE;
-- Staff can record an existing relationship without asserting website-form consent.
ALTER TABLE inquiries DROP CONSTRAINT IF EXISTS inquiries_consent_to_contact_check;

CREATE TABLE IF NOT EXISTS inquiry_additional_contacts (
    additional_contact_id SERIAL PRIMARY KEY,
    inquiry_id INT NOT NULL REFERENCES inquiries(inquiry_id) ON DELETE CASCADE,
    full_name VARCHAR(100) NOT NULL,
    email VARCHAR(255) NOT NULL,
    relationship VARCHAR(100),
    UNIQUE (inquiry_id, email)
);

CREATE INDEX IF NOT EXISTS inquiries_contact_idx ON inquiries (contact_id);

COMMIT;
