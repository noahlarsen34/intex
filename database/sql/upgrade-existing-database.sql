-- Upgrade an existing SRCA database initialized with setup.sql.
-- Run as the database administrator against the intended database.
-- Based on the migrations listed below. Excludes local demo and test data.
BEGIN;
SET LOCAL search_path TO public;

-- add-app-sessions.sql
CREATE TABLE IF NOT EXISTS public.app_sessions (
    sid VARCHAR(255) PRIMARY KEY,
    sess JSONB NOT NULL,
    expire TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS app_sessions_expire_idx
    ON public.app_sessions (expire);

-- add-cognito-staff-identity.sql
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS cognito_sub TEXT,
    ALTER COLUMN password_hash DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS users_cognito_sub_unique ON users (cognito_sub);

-- add-field-worker.sql
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_role_name_check;
ALTER TABLE roles ADD CONSTRAINT roles_role_name_check
    CHECK (role_name IN ('Admin', 'Editor', 'Viewer', 'Field Worker'));
INSERT INTO roles (role_name, role_description)
VALUES ('Field Worker', 'Field workspace access')
ON CONFLICT (role_name) DO NOTHING;

-- add-staff-field-access.sql
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS additional_field_access BOOLEAN NOT NULL DEFAULT FALSE;

-- add-about-content.sql
CREATE TABLE IF NOT EXISTS about_content_versions (
    version_id SERIAL PRIMARY KEY,
    content JSONB NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('draft', 'published', 'restored')),
    author_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- extend-page-content.sql
ALTER TABLE about_content_versions
    ADD COLUMN IF NOT EXISTS page_key TEXT NOT NULL DEFAULT 'about';
CREATE INDEX IF NOT EXISTS content_versions_page_version_idx
    ON about_content_versions (page_key, version_id DESC);

-- add-lite-crm.sql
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

-- add-university-application-tracking.sql
ALTER TABLE inquiries
    ADD COLUMN IF NOT EXISTS university_brief_id VARCHAR(32);

CREATE INDEX IF NOT EXISTS inquiries_university_brief_idx
    ON inquiries (university_brief_id, inquiry_status)
    WHERE university_brief_id IS NOT NULL;

-- migrations/003_university_name.sql
ALTER TABLE inquiries
    ADD COLUMN IF NOT EXISTS university_name VARCHAR(150);

-- add-crm-email-history.sql
CREATE TABLE IF NOT EXISTS inquiry_emails (
    email_id SERIAL PRIMARY KEY,
    inquiry_id INT NOT NULL REFERENCES inquiries(inquiry_id) ON DELETE CASCADE,
    email_direction VARCHAR(10) NOT NULL CHECK (email_direction IN ('inbound', 'outbound')),
    email_from VARCHAR(255) NOT NULL,
    email_to VARCHAR(255) NOT NULL,
    email_subject VARCHAR(255) NOT NULL,
    email_body TEXT NOT NULL,
    email_occurred_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    email_logged_by INT REFERENCES users(user_id) ON DELETE RESTRICT,
    source_note_id INT UNIQUE REFERENCES inquiry_notes(note_id) ON DELETE SET NULL
);

ALTER TABLE inquiry_emails
    ADD COLUMN IF NOT EXISTS source_note_id INT UNIQUE REFERENCES inquiry_notes(note_id) ON DELETE SET NULL;

ALTER TABLE inquiry_emails
    ALTER COLUMN email_logged_by DROP NOT NULL;

CREATE INDEX IF NOT EXISTS inquiry_emails_history_idx
    ON inquiry_emails (inquiry_id, email_occurred_at DESC);

INSERT INTO inquiry_emails (
    inquiry_id, email_direction, email_from, email_to, email_subject, email_body,
    email_occurred_at, email_logged_by, source_note_id
)
SELECT n.inquiry_id, 'outbound', 'SR&C (legacy sender address not recorded)',
    regexp_replace(split_part(n.internal_note, E'\n', 1), '^Email sent to ', ''),
    regexp_replace(split_part(n.internal_note, E'\n', 2), '^Subject: ', ''),
    substring(n.internal_note from position(E'\n\n' in n.internal_note) + 2),
    n.note_created_at, n.note_author_id, n.note_id
FROM inquiry_notes n
WHERE n.internal_note LIKE 'Email sent to %'
  AND position(E'\nSubject: ' in n.internal_note) > 0
  AND position(E'\n\n' in n.internal_note) > 0
  AND NOT EXISTS (
      SELECT 1 FROM inquiry_emails e WHERE e.source_note_id = n.note_id
  );

-- add-admin-operational-settings.sql
CREATE TABLE IF NOT EXISTS app_settings (
    settings_id SMALLINT PRIMARY KEY CHECK (settings_id = 1),
    crm_default_owner_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    crm_default_owner_overridden BOOLEAN NOT NULL DEFAULT FALSE,
    crm_response_sla_business_days SMALLINT NOT NULL DEFAULT 5 CHECK (crm_response_sla_business_days BETWEEN 1 AND 30),
    crm_email_signature TEXT NOT NULL DEFAULT 'Solomon Rise & Care Association',
    inquiry_ack_email_subject VARCHAR(150) NOT NULL DEFAULT 'We received your SR&C inquiry',
    inquiry_ack_email_body TEXT NOT NULL DEFAULT 'Thank you for getting in touch with Solomon Rise & Care Association. Our team will review your inquiry.',
    owner_assignment_email_subject VARCHAR(150) NOT NULL DEFAULT 'New SR&C inquiry',
    owner_assignment_email_body TEXT NOT NULL DEFAULT 'Inquiry #{{inquiry_id}} from {{contact_name}} was assigned to you. Open the Admin portal and select Relationships to review it.',
    crm_response_templates JSONB NOT NULL DEFAULT '{}'::jsonb,
    updated_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE app_settings ADD COLUMN IF NOT EXISTS crm_response_templates JSONB NOT NULL DEFAULT '{}'::jsonb;

INSERT INTO app_settings (settings_id) VALUES (1)
ON CONFLICT (settings_id) DO NOTHING;

-- migrations/005_inquiry_ai_triage.sql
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

-- migrations/001_field_offline_foundation.sql
-- Additive, repeatable upgrade for databases created before field sync support.

CREATE TABLE IF NOT EXISTS field_project_assignments (
    assignment_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE RESTRICT,
    assigned_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    unassigned_at TIMESTAMPTZ,
    CHECK (unassigned_at IS NULL OR unassigned_at >= assigned_at)
);

CREATE UNIQUE INDEX IF NOT EXISTS uq_field_project_assignment_active
    ON field_project_assignments (user_id, project_id)
    WHERE unassigned_at IS NULL;

ALTER TABLE field_entries
    ADD COLUMN IF NOT EXISTS client_submission_id UUID;

CREATE UNIQUE INDEX IF NOT EXISTS uq_field_entries_client_submission_id
    ON field_entries (client_submission_id)
    WHERE client_submission_id IS NOT NULL;

-- migrations/002_field_consent_capture.sql
-- Store the consent decision and details without requiring a media URL.
-- Existing media_consent rows represent recorded consent, so preserve them as granted.

ALTER TABLE media_consent
    ALTER COLUMN file_url DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS consent_given BOOLEAN;

UPDATE media_consent
SET consent_given = TRUE
WHERE consent_given IS NULL;

ALTER TABLE media_consent
    ALTER COLUMN consent_given SET NOT NULL,
    ALTER COLUMN consent_given DROP DEFAULT;

-- migrations/003_field_photo_storage.sql
-- Add storage metadata for field photos; object bytes live outside PostgreSQL.

ALTER TABLE media_consent
    ADD COLUMN IF NOT EXISTS storage_key TEXT,
    ADD COLUMN IF NOT EXISTS file_content_type VARCHAR(100),
    ADD COLUMN IF NOT EXISTS file_size_bytes INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS uq_media_consent_storage_key
    ON media_consent (storage_key)
    WHERE storage_key IS NOT NULL;

-- migrations/004_field_fractional_hours.sql
-- Store business hours with hundredth-hour precision across older databases.

ALTER TABLE field_entries
    ALTER COLUMN hours_worked TYPE DECIMAL(10, 2)
    USING hours_worked::DECIMAL(10, 2);

-- add-field-review-workflow.sql
-- Adds persistent review decisions and consent details for field submissions.
-- Run once against the database configured by DATABASE_URL.

ALTER TABLE field_entries
    ADD COLUMN IF NOT EXISTS review_note TEXT,
    ADD COLUMN IF NOT EXISTS reviewed_at TIMESTAMPTZ;

ALTER TABLE media_consent
    ALTER COLUMN file_url DROP NOT NULL;

ALTER TABLE media_consent
    ADD COLUMN IF NOT EXISTS consent_scope VARCHAR(120) NOT NULL DEFAULT 'Public story and photo';

ALTER TABLE field_entries DROP CONSTRAINT IF EXISTS field_entries_review_status_check;
ALTER TABLE field_entries ADD CONSTRAINT field_entries_review_status_check
    CHECK (review_status IN ('pending', 'approved', 'rejected', 'changes_requested', 'withdrawn'));

CREATE INDEX IF NOT EXISTS field_entries_review_queue_idx
    ON field_entries (review_status, submitted_at DESC);

-- migrations/005_project_sites.sql
-- Sites are mapable locations that belong to a parent project.

CREATE TABLE IF NOT EXISTS project_sites (
    site_id SERIAL PRIMARY KEY,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE CASCADE,
    site_name VARCHAR(150) NOT NULL,
    site_type VARCHAR(60) NOT NULL,
    location_name VARCHAR(180) NOT NULL,
    public_description TEXT NOT NULL,
    latitude DECIMAL(9, 6) NOT NULL CHECK (latitude BETWEEN -13 AND -4),
    longitude DECIMAL(9, 6) NOT NULL CHECK (longitude BETWEEN 154 AND 171),
    site_status VARCHAR(40) NOT NULL DEFAULT 'In progress',
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    source_entry_id INT UNIQUE REFERENCES field_entries(entry_id) ON DELETE SET NULL,
    created_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE field_entries
    ADD COLUMN IF NOT EXISTS site_id INT REFERENCES project_sites(site_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS project_sites_public_project_idx
    ON project_sites (project_id, site_name) WHERE is_published = TRUE;

CREATE UNIQUE INDEX IF NOT EXISTS uq_project_sites_project_name
    ON project_sites (project_id, site_name);

CREATE INDEX IF NOT EXISTS field_entries_site_idx
    ON field_entries (site_id) WHERE site_id IS NOT NULL;

-- migrations/006_project_hubs.sql
-- Reusable central locations shared by multiple projects.

CREATE TABLE IF NOT EXISTS project_hubs (
    hub_id SERIAL PRIMARY KEY,
    hub_name VARCHAR(150) NOT NULL UNIQUE,
    location_name VARCHAR(180) NOT NULL,
    area VARCHAR(100),
    latitude DECIMAL(9, 6) NOT NULL CHECK (latitude BETWEEN -13 AND -4),
    longitude DECIMAL(9, 6) NOT NULL CHECK (longitude BETWEEN 154 AND 171),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

ALTER TABLE projects_businesses
    ADD COLUMN IF NOT EXISTS hub_id INT REFERENCES project_hubs(hub_id) ON DELETE SET NULL;

CREATE INDEX IF NOT EXISTS projects_businesses_hub_idx ON projects_businesses (hub_id);

-- migrations/007_field_gps_capture.sql
ALTER TABLE public.field_entries ADD COLUMN IF NOT EXISTS deleted_at TIMESTAMPTZ;

ALTER TABLE public.field_entries
    ADD COLUMN IF NOT EXISTS gps_accuracy_m DECIMAL(8, 2),
    ADD COLUMN IF NOT EXISTS gps_captured_at TIMESTAMPTZ;

-- add-public-impact-map.sql
-- Public map metadata is maintained by administrators. A project appears only
-- when it is published and its project-level location and public description
-- have been reviewed.

ALTER TABLE projects_businesses
    ADD COLUMN IF NOT EXISTS project_public_description TEXT,
    ADD COLUMN IF NOT EXISTS project_location_name VARCHAR(180),
    ADD COLUMN IF NOT EXISTS project_area VARCHAR(100),
    ADD COLUMN IF NOT EXISTS project_public_status VARCHAR(40) NOT NULL DEFAULT 'In progress',
    ADD COLUMN IF NOT EXISTS project_lat DECIMAL(9, 6),
    ADD COLUMN IF NOT EXISTS project_lng DECIMAL(9, 6);

CREATE INDEX IF NOT EXISTS field_entries_approved_project_date_idx
    ON field_entries (project_id, entry_date DESC, submitted_at DESC)
    WHERE review_status = 'approved';

CREATE INDEX IF NOT EXISTS media_consent_active_entry_idx
    ON media_consent (entry_id, media_num)
    WHERE withdrawn_at IS NULL;

-- add-field-photo-deletion.sql
ALTER TABLE public.media_consent
    ADD COLUMN IF NOT EXISTS photo_expected BOOLEAN,
    ADD COLUMN IF NOT EXISTS photo_deleted_at TIMESTAMPTZ;

-- add-crm-overdue-reminders.sql
ALTER TABLE public.inquiries
    ADD COLUMN IF NOT EXISTS overdue_reminder_sent_at TIMESTAMPTZ;
-- Project photos uploaded by administrators from the project create/edit form.
CREATE TABLE IF NOT EXISTS project_photos (
    photo_id SERIAL PRIMARY KEY,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE CASCADE,
    storage_key TEXT UNIQUE,
    caption VARCHAR(250),
    uploaded_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS project_photos_project_idx
    ON project_photos (project_id, uploaded_at, photo_id);

-- migrations/007_project_office_assignments.sql
CREATE TABLE IF NOT EXISTS project_office_assignments (
    assignment_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE RESTRICT,
    assigned_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    unassigned_at TIMESTAMPTZ,
    CHECK (unassigned_at IS NULL OR unassigned_at >= assigned_at)
);
CREATE UNIQUE INDEX IF NOT EXISTS uq_project_office_assignment_active
    ON project_office_assignments (user_id, project_id)
    WHERE unassigned_at IS NULL;
CREATE INDEX IF NOT EXISTS project_office_assignments_project_idx
    ON project_office_assignments (project_id, user_id)
    WHERE unassigned_at IS NULL;

-- add-accountability-document-requests.sql
CREATE TABLE IF NOT EXISTS accountability_document_requests (
    request_id BIGSERIAL PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    email VARCHAR(254) NOT NULL,
    organization VARCHAR(200),
    requested VARCHAR(160) NOT NULL,
    message TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'completed')),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX IF NOT EXISTS accountability_document_requests_submitted_idx
    ON accountability_document_requests (submitted_at DESC);

-- add-inquiry-submitted-contact.sql
ALTER TABLE public.inquiries ADD COLUMN IF NOT EXISTS submitted_contact JSONB;

-- migrations/008_inquiry_contact_details.sql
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
UPDATE public.inquiries
SET inquiry_status = CASE WHEN first_response_at IS NULL THEN 'Pending' ELSE 'Contacted' END
WHERE inquiry_status = 'New';
ALTER TABLE public.inquiries ALTER COLUMN inquiry_status SET DEFAULT 'Pending';
ALTER TABLE public.inquiries ADD CONSTRAINT inquiries_inquiry_status_check
    CHECK (inquiry_status IN ('Pending', 'Contacted', 'In conversation', 'Partner/Donor', 'Closed'));

COMMIT;
