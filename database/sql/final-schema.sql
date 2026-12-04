-- Consolidated SR&C schema for a fresh PostgreSQL database.
-- Run once on an empty database. Do not run on an existing database; use the individual migrations instead.
-- Source order follows the base schema and additive migrations. Local demo/test scripts are excluded.

-- ============================================================================
-- Source: database/sql/setup.sql
-- ============================================================================
-- ============================================================================
-- SRCA Unified Database Schema (3NF with Surrogate Keys)
-- Tables model the public pillars/projects, staff workflows, inquiries, and field submissions used by the Express views.
-- Target: PostgreSQL 15+ (AWS RDS)
-- ============================================================================

-- 1. Roles & Staff Authentication (RBAC + MFA)
-- Staff identities and audit records support the future /admin login, permissions, and review tools.
CREATE TABLE roles (
    role_id SERIAL PRIMARY KEY,
    role_name VARCHAR(20) NOT NULL UNIQUE CHECK (role_name IN ('Admin', 'Editor', 'Viewer', 'Field Worker')),
    role_description TEXT
);

CREATE TABLE users (
    user_id SERIAL PRIMARY KEY,
    role_id INT NOT NULL REFERENCES roles(role_id) ON DELETE RESTRICT,
    first_name VARCHAR(50) NOT NULL,
    last_name VARCHAR(50) NOT NULL,
    email VARCHAR(255) NOT NULL UNIQUE,
    cognito_sub TEXT,
    additional_field_access BOOLEAN NOT NULL DEFAULT FALSE,
    password_hash TEXT,
    mfa_enabled BOOLEAN NOT NULL DEFAULT FALSE,
    mfa_secret TEXT,
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    last_login_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX users_cognito_sub_unique ON users (cognito_sub);

CREATE TABLE audit_logs (
    log_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    action_type VARCHAR(50) NOT NULL,
    target_table VARCHAR(50),
    target_record_id INT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 2. Standardized Pillars Lookup
-- These three names correspond to routes/publicRoutes.js pillar slugs and public homepage cards.
CREATE TABLE pillars (
    pillar_id SERIAL PRIMARY KEY,
    pillar_name VARCHAR(50) NOT NULL UNIQUE CHECK (pillar_name IN ('Education', 'Basic Human Needs', 'Job Creation')),
    pillar_description TEXT
);

-- 3. CRM: Contacts, Inquiries, Multi-Select Junctions & Internal Notes
-- Contact form selections are normalized here for staff review in the CRM routes.
CREATE TABLE contacts (
    contact_id SERIAL PRIMARY KEY,
    contact_first VARCHAR(50) NOT NULL,
    contact_last VARCHAR(50) NOT NULL,
    contact_email VARCHAR(255) NOT NULL UNIQUE,
    phone VARCHAR(30),
    organization VARCHAR(150),
    org_role VARCHAR(100),
    country_state VARCHAR(100),
    newsletter_opt_in BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE inquiries (
    inquiry_id SERIAL PRIMARY KEY,
    contact_id INT NOT NULL REFERENCES contacts(contact_id) ON DELETE CASCADE,
    assigned_owner_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    inquiry_type VARCHAR(30) NOT NULL CHECK (
        inquiry_type IN ('Donor', 'Funder', 'University', 'Business', 'Volunteer/Mentor', 'Other')
    ),
    giving_range VARCHAR(50),
    university_program VARCHAR(150),
    university_name VARCHAR(150),
    university_brief_id VARCHAR(32),
    message TEXT NOT NULL,
    source_page VARCHAR(255),
    consent_to_contact BOOLEAN NOT NULL DEFAULT TRUE CHECK (consent_to_contact = TRUE),
    inquiry_status VARCHAR(30) NOT NULL DEFAULT 'New' CHECK (
        inquiry_status IN ('New', 'Contacted', 'In conversation', 'Partner/Donor', 'Closed')
    ),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE inquiry_pillars (
    inquiry_id INT NOT NULL REFERENCES inquiries(inquiry_id) ON DELETE CASCADE,
    pillar_id INT NOT NULL REFERENCES pillars(pillar_id) ON DELETE RESTRICT,
    PRIMARY KEY (inquiry_id, pillar_id)
);

CREATE TABLE inquiry_support_types (
    inquiry_id INT NOT NULL REFERENCES inquiries(inquiry_id) ON DELETE CASCADE,
    support_type VARCHAR(50) NOT NULL CHECK (
        support_type IN ('Funding', 'Student projects', 'Mentoring', 'Expertise', 'In-kind')
    ),
    PRIMARY KEY (inquiry_id, support_type)
);

CREATE TABLE inquiry_notes (
    note_id SERIAL PRIMARY KEY,
    inquiry_id INT NOT NULL REFERENCES inquiries(inquiry_id) ON DELETE CASCADE,
    note_author_id INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    note_num INT NOT NULL,
    internal_note TEXT NOT NULL,
    note_created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (inquiry_id, note_num)
);

CREATE TABLE inquiry_emails (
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

CREATE INDEX inquiry_emails_history_idx ON inquiry_emails (inquiry_id, email_occurred_at DESC);

CREATE TABLE app_settings (
    settings_id SMALLINT PRIMARY KEY CHECK (settings_id = 1),
    crm_default_owner_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    crm_default_owner_overridden BOOLEAN NOT NULL DEFAULT FALSE,
    crm_response_sla_business_days SMALLINT NOT NULL DEFAULT 5 CHECK (crm_response_sla_business_days BETWEEN 1 AND 30),
    crm_email_signature TEXT NOT NULL DEFAULT 'Solomon Rise & Care Association',
    inquiry_ack_email_subject VARCHAR(150) NOT NULL DEFAULT 'We received your SRCA inquiry',
    inquiry_ack_email_body TEXT NOT NULL DEFAULT 'Thank you for getting in touch with Solomon Rise & Care Association. Our team will review your inquiry.',
    owner_assignment_email_subject VARCHAR(150) NOT NULL DEFAULT 'New SRCA inquiry',
    owner_assignment_email_body TEXT NOT NULL DEFAULT 'Inquiry #{{inquiry_id}} from {{contact_name}} was assigned to you. Open the Admin portal and select Relationships to review it.',
    updated_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO app_settings (settings_id) VALUES (1);

-- 4. Projects/Businesses, Field Entries & Media Consent
-- Field app submissions attach to a project; reviewed project data can feed public listings and impact reporting.
CREATE TABLE projects_businesses (
    project_id SERIAL PRIMARY KEY,
    pillar_id INT NOT NULL REFERENCES pillars(pillar_id) ON DELETE RESTRICT,
    hub_id INT,
    project_name VARCHAR(150) NOT NULL UNIQUE,
    project_start_date DATE NOT NULL,
    self_sustaining_progress VARCHAR(100) NOT NULL,
    project_is_published BOOLEAN NOT NULL DEFAULT FALSE
);

CREATE TABLE project_photos (
    photo_id SERIAL PRIMARY KEY,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE CASCADE,
    storage_key TEXT UNIQUE,
    caption VARCHAR(250),
    uploaded_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    uploaded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX project_photos_project_idx ON project_photos (project_id, uploaded_at, photo_id);

CREATE TABLE project_hubs (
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
ALTER TABLE projects_businesses ADD CONSTRAINT projects_businesses_hub_fk
    FOREIGN KEY (hub_id) REFERENCES project_hubs(hub_id) ON DELETE SET NULL;

-- Field workers can be assigned to several projects over time. Preserve the
-- assignment history while allowing only one active assignment per pair.
CREATE TABLE field_project_assignments (
    assignment_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE RESTRICT,
    assigned_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    unassigned_at TIMESTAMPTZ,
    CHECK (unassigned_at IS NULL OR unassigned_at >= assigned_at)
);

CREATE UNIQUE INDEX uq_field_project_assignment_active
    ON field_project_assignments (user_id, project_id)
    WHERE unassigned_at IS NULL;

CREATE TABLE field_entries (
    entry_id SERIAL PRIMARY KEY,
    -- Device-generated ID makes retries safe when an offline entry is uploaded.
    client_submission_id UUID,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE RESTRICT,
    recorded_by_user_id INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    reviewed_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    entry_type VARCHAR(30) NOT NULL CHECK (
        entry_type IN ('visit', 'people served', 'business metrics', 'story')
    ),
    entry_date DATE NOT NULL,
    gps_lat DECIMAL(9, 6),
    gps_long DECIMAL(9, 6),
    gps_accuracy_m DECIMAL(8, 2),
    gps_captured_at TIMESTAMPTZ,
    people_served INT CHECK (people_served >= 0),
    employees_count INT CHECK (employees_count >= 0),
    hours_worked DECIMAL(10, 2) CHECK (hours_worked >= 0),
    monthly_revenue DECIMAL(12, 2) CHECK (monthly_revenue >= 0),
    field_note TEXT,
    review_status VARCHAR(20) NOT NULL DEFAULT 'pending' CHECK (
        review_status IN ('pending', 'approved', 'rejected')
    ),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE UNIQUE INDEX uq_field_entries_client_submission_id
    ON field_entries (client_submission_id)
    WHERE client_submission_id IS NOT NULL;

CREATE TABLE project_sites (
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

CREATE UNIQUE INDEX uq_project_sites_project_name ON project_sites (project_id, site_name);

ALTER TABLE field_entries ADD COLUMN site_id INT REFERENCES project_sites(site_id) ON DELETE SET NULL;

CREATE TABLE media_consent (
    media_id SERIAL PRIMARY KEY,
    entry_id INT NOT NULL REFERENCES field_entries(entry_id) ON DELETE CASCADE,
    media_num INT NOT NULL,
    file_url TEXT,
    storage_key TEXT,
    file_content_type VARCHAR(100),
    file_size_bytes INTEGER,
    caption TEXT,
    consent_given BOOLEAN NOT NULL,
    consenter_name VARCHAR(100) NOT NULL,
    is_minor BOOLEAN NOT NULL DEFAULT FALSE,
    guardian_name VARCHAR(100),
    consent_date DATE NOT NULL,
    withdrawn_at TIMESTAMPTZ,
    photo_expected BOOLEAN,
    photo_deleted_at TIMESTAMPTZ,
    UNIQUE (entry_id, media_num),
    -- Enforces minor guardian consent rule at the database level
    CONSTRAINT chk_minor_guardian CHECK (
        is_minor = FALSE OR (guardian_name IS NOT NULL AND LENGTH(TRIM(guardian_name)) > 0)
    )
);

CREATE UNIQUE INDEX uq_media_consent_storage_key
    ON media_consent (storage_key)
    WHERE storage_key IS NOT NULL;

-- ============================================================================
-- Seed Data for Lookup Tables & Initial Test Accounts
-- Minimal sample lookups/projects keep the schema demonstrable; these rows are not verified public impact claims.
-- ============================================================================
INSERT INTO roles (role_name, role_description) VALUES
    ('Admin', 'Full system access, role management, consent overrides, and CSV exports'),
    ('Editor', 'Review/approve field entries, full CRM CRUD, edit public content, verify consent'),
    ('Viewer', 'Read-only access to Business Dashboard, CRM records, and impact reports'),
    ('Field Worker', 'Field workspace access');

INSERT INTO pillars (pillar_name, pillar_description) VALUES
    ('Education', 'Literacy, tutoring, school resources, and digital skills training'),
    ('Basic Human Needs', 'Clean water access, sanitation, shelter, and community health'),
    ('Job Creation', 'Local micro-enterprises and sustainable employment initiatives');

INSERT INTO projects_businesses (pillar_id, project_name, project_start_date, self_sustaining_progress, project_is_published) VALUES
    (2, 'Honiara Clean Water', '2025-03-01', 'Grant-funded', TRUE),
    (3, 'Malaita Coconut Oil Co.', '2025-06-15', '75% self-sustaining', TRUE),
    (1, 'Guadalcanal Literacy Hub', '2025-09-01', 'Grant-funded', TRUE);


-- ============================================================================
-- Source: database/sql/add-app-sessions.sql
-- ============================================================================
BEGIN;

CREATE TABLE IF NOT EXISTS public.app_sessions (
    sid VARCHAR(255) PRIMARY KEY,
    sess JSONB NOT NULL,
    expire TIMESTAMPTZ NOT NULL
);

CREATE INDEX IF NOT EXISTS app_sessions_expire_idx
    ON public.app_sessions (expire);

COMMIT;


-- ============================================================================
-- Source: database/sql/migrations/001_field_offline_foundation.sql
-- ============================================================================
-- Additive, repeatable upgrade for databases created before field sync support.
BEGIN;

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

COMMIT;


-- ============================================================================
-- Source: database/sql/migrations/002_field_consent_capture.sql
-- ============================================================================
-- Store the consent decision and details without requiring a media URL.
-- Existing media_consent rows represent recorded consent, so preserve them as granted.
BEGIN;

ALTER TABLE media_consent
    ALTER COLUMN file_url DROP NOT NULL,
    ADD COLUMN IF NOT EXISTS consent_given BOOLEAN;

UPDATE media_consent
SET consent_given = TRUE
WHERE consent_given IS NULL;

ALTER TABLE media_consent
    ALTER COLUMN consent_given SET NOT NULL,
    ALTER COLUMN consent_given DROP DEFAULT;

COMMIT;


-- ============================================================================
-- Source: database/sql/migrations/003_field_photo_storage.sql
-- ============================================================================
-- Add storage metadata for field photos; object bytes live outside PostgreSQL.
BEGIN;

ALTER TABLE media_consent
    ADD COLUMN IF NOT EXISTS storage_key TEXT,
    ADD COLUMN IF NOT EXISTS file_content_type VARCHAR(100),
    ADD COLUMN IF NOT EXISTS file_size_bytes INTEGER;

CREATE UNIQUE INDEX IF NOT EXISTS uq_media_consent_storage_key
    ON media_consent (storage_key)
    WHERE storage_key IS NOT NULL;

COMMIT;


-- ============================================================================
-- Source: database/sql/migrations/003_university_name.sql
-- ============================================================================
ALTER TABLE inquiries
    ADD COLUMN IF NOT EXISTS university_name VARCHAR(150);


-- ============================================================================
-- Source: database/sql/migrations/004_field_fractional_hours.sql
-- ============================================================================
-- Store business hours with hundredth-hour precision across older databases.
BEGIN;

ALTER TABLE field_entries
    ALTER COLUMN hours_worked TYPE DECIMAL(10, 2)
    USING hours_worked::DECIMAL(10, 2);

COMMIT;


-- ============================================================================
-- Source: database/sql/migrations/005_inquiry_ai_triage.sql
-- ============================================================================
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


-- ============================================================================
-- Source: database/sql/migrations/005_project_sites.sql
-- ============================================================================
-- Sites are mapable locations that belong to a parent project.
BEGIN;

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

COMMIT;


-- ============================================================================
-- Source: database/sql/migrations/006_project_hubs.sql
-- ============================================================================
-- Reusable central locations shared by multiple projects.
BEGIN;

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

COMMIT;


-- ============================================================================
-- Source: database/sql/migrations/007_field_gps_capture.sql
-- ============================================================================
-- Store GPS fix quality and timestamp with field entry coordinates.
BEGIN;

ALTER TABLE public.field_entries
    ADD COLUMN IF NOT EXISTS gps_accuracy_m DECIMAL(8, 2),
    ADD COLUMN IF NOT EXISTS gps_captured_at TIMESTAMPTZ;

COMMIT;


-- ============================================================================
-- Source: database/sql/add-lite-crm.sql
-- ============================================================================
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


-- ============================================================================
-- Source: database/sql/add-field-review-workflow.sql
-- ============================================================================
-- Adds persistent review decisions and consent details for field submissions.
-- Run once against the database configured by DATABASE_URL.
BEGIN;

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

COMMIT;


-- ============================================================================
-- Source: database/sql/add-field-photo-deletion.sql
-- ============================================================================
BEGIN;

ALTER TABLE public.media_consent
    ADD COLUMN IF NOT EXISTS photo_expected BOOLEAN,
    ADD COLUMN IF NOT EXISTS photo_deleted_at TIMESTAMPTZ;

COMMIT;


-- ============================================================================
-- Source: database/sql/add-public-impact-map.sql
-- ============================================================================
-- Public map metadata is maintained by administrators. A project appears only
-- when it is published and its project-level location and public description
-- have been reviewed.
BEGIN;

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

COMMIT;


-- ============================================================================
-- Source: database/sql/add-job-creation-business-projects.sql
-- ============================================================================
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
        'CafÃ© and shave ice shop',
        'A women-led cafÃ© and shave ice shop intended to create local jobs and practical experience in food service and business operations. SR&C is exploring a location outside the hotels; rent quotes and a financial forecast are in progress.',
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


-- ============================================================================
-- Source: database/sql/add-project-photos.sql
-- ============================================================================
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


-- ============================================================================
-- Source: database/sql/add-staff-field-access.sql
-- ============================================================================
ALTER TABLE users
    ADD COLUMN IF NOT EXISTS additional_field_access BOOLEAN NOT NULL DEFAULT FALSE;


-- ============================================================================
-- Source: database/sql/add-about-content.sql
-- ============================================================================
CREATE TABLE IF NOT EXISTS about_content_versions (
    version_id SERIAL PRIMARY KEY,
    content JSONB NOT NULL,
    action TEXT NOT NULL CHECK (action IN ('draft', 'published', 'restored')),
    author_id INTEGER REFERENCES users(user_id) ON DELETE SET NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);


-- ============================================================================
-- Source: database/sql/extend-page-content.sql
-- ============================================================================
BEGIN;
ALTER TABLE about_content_versions
    ADD COLUMN IF NOT EXISTS page_key TEXT NOT NULL DEFAULT 'about';
CREATE INDEX IF NOT EXISTS content_versions_page_version_idx
    ON about_content_versions (page_key, version_id DESC);
COMMIT;


-- ============================================================================
-- Source: database/sql/add-cognito-staff-identity.sql
-- ============================================================================
BEGIN;

ALTER TABLE users
    ADD COLUMN IF NOT EXISTS cognito_sub TEXT,
    ALTER COLUMN password_hash DROP NOT NULL;

CREATE UNIQUE INDEX IF NOT EXISTS users_cognito_sub_unique ON users (cognito_sub);

COMMIT;


-- ============================================================================
-- Source: database/sql/add-field-worker.sql
-- ============================================================================
BEGIN;
ALTER TABLE roles DROP CONSTRAINT IF EXISTS roles_role_name_check;
ALTER TABLE roles ADD CONSTRAINT roles_role_name_check
    CHECK (role_name IN ('Admin', 'Editor', 'Viewer', 'Field Worker'));
INSERT INTO roles (role_name, role_description)
VALUES ('Field Worker', 'Field workspace access')
ON CONFLICT (role_name) DO NOTHING;
COMMIT;


-- ============================================================================
-- Source: database/sql/add-university-application-tracking.sql
-- ============================================================================
BEGIN;

ALTER TABLE inquiries
    ADD COLUMN IF NOT EXISTS university_brief_id VARCHAR(32);

CREATE INDEX IF NOT EXISTS inquiries_university_brief_idx
    ON inquiries (university_brief_id, inquiry_status)
    WHERE university_brief_id IS NOT NULL;

COMMIT;


-- ============================================================================
-- Source: database/sql/add-crm-email-history.sql
-- ============================================================================
BEGIN;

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
SELECT n.inquiry_id, 'outbound', 'SRCA (legacy sender address not recorded)',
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

COMMIT;


-- ============================================================================
-- Source: database/sql/add-admin-operational-settings.sql
-- ============================================================================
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
    updated_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

INSERT INTO app_settings (settings_id) VALUES (1)
ON CONFLICT (settings_id) DO NOTHING;

COMMIT;


-- ============================================================================
-- Source: database/sql/add-accountability-document-requests.sql
-- ============================================================================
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


-- ============================================================================
-- Source: database/sql/add-crm-overdue-reminders.sql
-- ============================================================================
BEGIN;

ALTER TABLE public.inquiries
    ADD COLUMN IF NOT EXISTS overdue_reminder_sent_at TIMESTAMPTZ;

COMMIT;


