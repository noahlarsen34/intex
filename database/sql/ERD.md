# Database Entity Relationship Diagram

```mermaid
erDiagram
    ROLES {
        int role_id PK
        varchar role_name UK
        text role_description
    }
    USERS {
        int user_id PK
        int role_id FK
        varchar first_name
        varchar last_name
        varchar email UK
        text cognito_sub UK
        boolean additional_field_access
        text password_hash
        boolean mfa_enabled
        text mfa_secret
        boolean is_active
        timestamptz last_login_at
        timestamptz created_at
    }
    AUDIT_LOGS {
        int log_id PK
        int user_id FK
        varchar action_type
        varchar target_table
        int target_record_id
        timestamptz created_at
    }
    PILLARS {
        int pillar_id PK
        varchar pillar_name UK
        text pillar_description
    }
    CONTACTS {
        int contact_id PK
        varchar contact_first
        varchar contact_last
        varchar contact_email UK
        varchar phone
        varchar organization
        varchar org_role
        varchar country_state
        boolean newsletter_opt_in
        timestamptz created_at
    }
    INQUIRIES {
        int inquiry_id PK
        int contact_id FK
        int assigned_owner_id FK
        varchar inquiry_type
        varchar giving_range
        varchar university_program
        varchar university_name
        varchar university_brief_id
        text message
        varchar source_page
        boolean consent_to_contact
        varchar inquiry_status
        timestamptz submitted_at
        timestamptz first_response_at
        date follow_up_on
        timestamptz overdue_reminder_sent_at
        varchar triage_pillar
        varchar triage_value
        boolean triage_spam
        varchar ai_triage_status
        varchar triage_review_status
    }
    INQUIRY_PILLARS {
        int inquiry_id PK, FK
        int pillar_id PK, FK
    }
    INQUIRY_SUPPORT_TYPES {
        int inquiry_id PK, FK
        varchar support_type PK
    }
    INQUIRY_NOTES {
        int note_id PK
        int inquiry_id FK
        int note_author_id FK
        int note_num
        text internal_note
        timestamptz note_created_at
    }
    INQUIRY_EMAILS {
        int email_id PK
        int inquiry_id FK
        varchar email_direction
        varchar email_from
        varchar email_to
        varchar email_subject
        text email_body
        timestamptz email_occurred_at
        int email_logged_by FK
        int source_note_id FK, UK
    }
    INQUIRY_ADDITIONAL_CONTACTS {
        int additional_contact_id PK
        int inquiry_id FK
        varchar full_name
        varchar email
        varchar relationship
    }
    INQUIRY_TRIAGE_OVERRIDE_LOGS {
        int override_id PK
        int inquiry_id FK
        int user_id FK
        varchar field_name
        text suggested_value
        text previous_value
        text final_value
        timestamptz overridden_at
    }
    APP_SETTINGS {
        smallint settings_id PK
        int crm_default_owner_id FK
        boolean crm_default_owner_overridden
        smallint crm_response_sla_business_days
        text crm_email_signature
        varchar inquiry_ack_email_subject
        text inquiry_ack_email_body
        varchar owner_assignment_email_subject
        text owner_assignment_email_body
        int updated_by_user_id FK
        timestamptz updated_at
    }
    ABOUT_CONTENT_VERSIONS {
        int version_id PK
        jsonb content
        text action
        int author_id FK
        timestamptz created_at
        text page_key
    }
    ACCOUNTABILITY_DOCUMENT_REQUESTS {
        bigint request_id PK
        varchar name
        varchar email
        varchar organization
        varchar requested
        text message
        varchar status
        timestamptz submitted_at
    }
    APP_SESSIONS {
        varchar sid PK
        jsonb sess
        timestamptz expire
    }
    PROJECTS_BUSINESSES {
        int project_id PK
        int pillar_id FK
        int hub_id FK
        varchar project_name UK
        date project_start_date
        varchar self_sustaining_progress
        boolean project_is_published
        text project_public_description
        varchar project_location_name
        varchar project_area
        varchar project_public_status
        decimal project_lat
        decimal project_lng
    }
    PROJECT_HUBS {
        int hub_id PK
        varchar hub_name UK
        varchar location_name
        varchar area
        decimal latitude
        decimal longitude
        boolean is_active
        int created_by_user_id FK
        timestamptz created_at
    }
    FIELD_PROJECT_ASSIGNMENTS {
        int assignment_id PK
        int user_id FK
        int project_id FK
        int assigned_by_user_id FK
        timestamptz assigned_at
        timestamptz unassigned_at
    }
    FIELD_ENTRIES {
        int entry_id PK
        uuid client_submission_id UK
        int project_id FK
        int recorded_by_user_id FK
        int reviewed_by_user_id FK
        varchar entry_type
        date entry_date
        decimal gps_lat
        decimal gps_long
        decimal gps_accuracy_m
        timestamptz gps_captured_at
        int people_served
        int employees_count
        decimal hours_worked
        decimal monthly_revenue
        text field_note
        varchar review_status
        text review_note
        timestamptz reviewed_at
        timestamptz submitted_at
        int site_id FK
    }
    PROJECT_SITES {
        int site_id PK
        int project_id FK
        varchar site_name
        varchar site_type
        varchar location_name
        text public_description
        decimal latitude
        decimal longitude
        varchar site_status
        boolean is_published
        int source_entry_id FK, UK
        int created_by_user_id FK
        timestamptz created_at
    }
    PROJECT_PHOTOS {
        int photo_id PK
        int project_id FK
        text storage_key UK
        varchar caption
        int uploaded_by_user_id FK
        timestamptz uploaded_at
    }
    MEDIA_CONSENT {
        int media_id PK
        int entry_id FK
        int media_num
        text file_url
        text storage_key UK
        varchar file_content_type
        int file_size_bytes
        text caption
        boolean consent_given
        varchar consenter_name
        boolean is_minor
        varchar guardian_name
        date consent_date
        varchar consent_scope
        timestamptz withdrawn_at
        boolean photo_expected
        timestamptz photo_deleted_at
    }

    ROLES ||--o{ USERS : assigns
    USERS ||--o{ AUDIT_LOGS : performs
    CONTACTS ||--o{ INQUIRIES : submits
    USERS o|--o{ INQUIRIES : owns
    INQUIRIES ||--o{ INQUIRY_PILLARS : has
    PILLARS ||--o{ INQUIRY_PILLARS : categorizes
    INQUIRIES ||--o{ INQUIRY_SUPPORT_TYPES : requests
    INQUIRIES ||--o{ INQUIRY_NOTES : has
    USERS ||--o{ INQUIRY_NOTES : authors
    INQUIRIES ||--o{ INQUIRY_EMAILS : has
    USERS o|--o{ INQUIRY_EMAILS : logs
    INQUIRY_NOTES o|--o| INQUIRY_EMAILS : sources
    INQUIRIES ||--o{ INQUIRY_ADDITIONAL_CONTACTS : includes
    INQUIRIES ||--o{ INQUIRY_TRIAGE_OVERRIDE_LOGS : records
    USERS ||--o{ INQUIRY_TRIAGE_OVERRIDE_LOGS : overrides
    USERS o|--o{ APP_SETTINGS : updates
    USERS o|--o{ APP_SETTINGS : owns_default_inquiries
    USERS o|--o{ ABOUT_CONTENT_VERSIONS : authors
    PILLARS ||--o{ PROJECTS_BUSINESSES : classifies
    PROJECT_HUBS o|--o{ PROJECTS_BUSINESSES : locates
    USERS ||--o{ FIELD_PROJECT_ASSIGNMENTS : receives
    PROJECTS_BUSINESSES ||--o{ FIELD_PROJECT_ASSIGNMENTS : assigns
    USERS o|--o{ FIELD_PROJECT_ASSIGNMENTS : assigns
    PROJECTS_BUSINESSES ||--o{ FIELD_ENTRIES : has
    USERS ||--o{ FIELD_ENTRIES : records
    USERS o|--o{ FIELD_ENTRIES : reviews
    PROJECTS_BUSINESSES ||--o{ PROJECT_SITES : contains
    FIELD_ENTRIES o|--o| PROJECT_SITES : originates
    USERS o|--o{ PROJECT_SITES : creates
    PROJECTS_BUSINESSES ||--o{ PROJECT_PHOTOS : displays
    USERS o|--o{ PROJECT_PHOTOS : uploads
    FIELD_ENTRIES ||--o{ MEDIA_CONSENT : has
```

`AUDIT_LOGS.target_table` and `target_record_id` form a polymorphic reference and do not have a database-enforced foreign key. `APP_SESSIONS` and `ACCOUNTABILITY_DOCUMENT_REQUESTS` are standalone tables.
