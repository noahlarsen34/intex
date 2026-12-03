BEGIN;

CREATE TABLE IF NOT EXISTS app_settings (
    settings_id SMALLINT PRIMARY KEY CHECK (settings_id = 1),
    crm_default_owner_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    crm_default_owner_overridden BOOLEAN NOT NULL DEFAULT FALSE,
    crm_response_sla_business_days SMALLINT NOT NULL DEFAULT 5 CHECK (crm_response_sla_business_days BETWEEN 1 AND 30),
    crm_email_signature TEXT NOT NULL DEFAULT 'Solomon Rise & Care Association',
    inquiry_ack_email_subject VARCHAR(150) NOT NULL DEFAULT 'We received your SRCA inquiry',
    inquiry_ack_email_body TEXT NOT NULL DEFAULT 'Thank you for getting in touch with Solomon Rise & Care Association. Our team will review your inquiry.',
    owner_assignment_email_subject VARCHAR(150) NOT NULL DEFAULT 'New SRCA inquiry',
    owner_assignment_email_body TEXT NOT NULL DEFAULT 'Inquiry #{{inquiry_id}} from {{contact_name}} was assigned to you. Open the Admin portal and select Relationships to review it.',
    crm_response_templates JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS crm_response_templates JSONB NOT NULL DEFAULT '{}'::jsonb;

INSERT INTO app_settings (settings_id) VALUES (1)
ON CONFLICT (settings_id) DO NOTHING;

COMMIT;
