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
    submitted_contact JSONB,
    inquiry_id SERIAL PRIMARY KEY,
    contact_id INT NOT NULL REFERENCES contacts(contact_id) ON DELETE CASCADE,
    contact_details JSONB,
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
    inquiry_status VARCHAR(30) NOT NULL DEFAULT 'Pending' CHECK (
        inquiry_status IN ('Pending', 'Contacted', 'In conversation', 'Partner/Donor', 'Closed')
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
    inquiry_ack_email_subject VARCHAR(150) NOT NULL DEFAULT 'We received your SR&C inquiry',
    inquiry_ack_email_body TEXT NOT NULL DEFAULT 'Thank you for getting in touch with Solomon Rise & Care Association. Our team will review your inquiry.',
    owner_assignment_email_subject VARCHAR(150) NOT NULL DEFAULT 'New SR&C inquiry',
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

CREATE TABLE accountability_document_requests (
    request_id BIGSERIAL PRIMARY KEY,
    name VARCHAR(160) NOT NULL,
    email VARCHAR(254) NOT NULL,
    organization VARCHAR(200),
    requested VARCHAR(160) NOT NULL,
    message TEXT NOT NULL,
    status VARCHAR(20) NOT NULL DEFAULT 'new' CHECK (status IN ('new', 'in_progress', 'completed')),
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX accountability_document_requests_submitted_idx ON accountability_document_requests (submitted_at DESC);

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

CREATE TABLE project_office_assignments (
    assignment_id SERIAL PRIMARY KEY,
    user_id INT NOT NULL REFERENCES users(user_id) ON DELETE RESTRICT,
    project_id INT NOT NULL REFERENCES projects_businesses(project_id) ON DELETE RESTRICT,
    assigned_by_user_id INT REFERENCES users(user_id) ON DELETE SET NULL,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    unassigned_at TIMESTAMPTZ,
    CHECK (unassigned_at IS NULL OR unassigned_at >= assigned_at)
);
CREATE UNIQUE INDEX uq_project_office_assignment_active ON project_office_assignments (user_id, project_id) WHERE unassigned_at IS NULL;
CREATE INDEX project_office_assignments_project_idx ON project_office_assignments (project_id, user_id) WHERE unassigned_at IS NULL;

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
    deleted_at TIMESTAMPTZ,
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
