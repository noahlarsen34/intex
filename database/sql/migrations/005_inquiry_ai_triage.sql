-- AI triage suggestions and human review for public inquiries.
ALTER TABLE inquiries
    ADD COLUMN IF NOT EXISTS triage_pillar VARCHAR(50),
    ADD COLUMN IF NOT EXISTS triage_value VARCHAR(12) NOT NULL DEFAULT 'Unsure',
    ADD COLUMN IF NOT EXISTS triage_spam BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS ai_triage_status VARCHAR(20) NOT NULL DEFAULT 'unavailable',
    ADD COLUMN IF NOT EXISTS triage_review_status VARCHAR(20);

UPDATE inquiries SET triage_review_status = 'approved' WHERE triage_review_status IS NULL;
ALTER TABLE inquiries ALTER COLUMN triage_review_status SET DEFAULT 'pending';
ALTER TABLE inquiries ALTER COLUMN triage_review_status SET NOT NULL;

COMMENT ON COLUMN inquiries.inquiry_type IS 'Current inquiry type selected by the submitter and editable by staff.';
COMMENT ON COLUMN inquiries.triage_pillar IS 'Current triage pillar; initially set by AI and editable by staff.';
COMMENT ON COLUMN inquiries.triage_value IS 'Current likely value; initially set by AI and editable by staff.';
COMMENT ON COLUMN inquiries.triage_spam IS 'Current spam flag; initially set by AI and editable by staff.';
COMMENT ON COLUMN inquiries.assigned_owner_id IS 'Current suggested or staff-selected inquiry owner.';

DO $$ BEGIN
    ALTER TABLE inquiries ADD CONSTRAINT inquiries_triage_pillar_check
        CHECK (triage_pillar IS NULL OR triage_pillar IN ('Education', 'Basic Human Needs', 'Job Creation'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    ALTER TABLE inquiries ADD CONSTRAINT inquiries_triage_value_check
        CHECK (triage_value IN ('Low', 'Medium', 'High', 'Very high', 'Unsure'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    ALTER TABLE inquiries ADD CONSTRAINT inquiries_ai_triage_status_check
        CHECK (ai_triage_status IN ('completed', 'unavailable'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
    ALTER TABLE inquiries ADD CONSTRAINT inquiries_triage_review_status_check
        CHECK (triage_review_status IN ('pending', 'approved', 'rejected'));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
CREATE TABLE IF NOT EXISTS inquiry_triage_override_logs (
    override_id SERIAL PRIMARY KEY,
    inquiry_id INT NOT NULL REFERENCES inquiries(inquiry_id) ON DELETE CASCADE,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    field_name VARCHAR(20) NOT NULL CHECK (field_name IN ('pillar', 'value', 'spam', 'owner')),
    suggested_value TEXT,
    previous_value TEXT,
    final_value TEXT,
    overridden_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS inquiries_triage_review_status_idx
    ON inquiries (triage_review_status, submitted_at DESC);
CREATE INDEX IF NOT EXISTS inquiry_triage_override_logs_inquiry_idx
    ON inquiry_triage_override_logs (inquiry_id, overridden_at DESC);
