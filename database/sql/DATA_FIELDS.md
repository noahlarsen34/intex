# Database Field Names

| Table | Field names |
|---|---|
| `about_content_versions` | `action`, `author_id`, `content`, `created_at`, `page_key`, `version_id` |
| `accountability_document_requests` | `email`, `message`, `name`, `organization`, `request_id`, `requested`, `status`, `submitted_at` |
| `app_sessions` | `expire`, `sess`, `sid` |
| `app_settings` | `crm_default_owner_id`, `crm_default_owner_overridden`, `crm_email_signature`, `crm_response_sla_business_days`, `inquiry_ack_email_body`, `inquiry_ack_email_subject`, `owner_assignment_email_body`, `owner_assignment_email_subject`, `settings_id`, `updated_at`, `updated_by_user_id` |
| `audit_logs` | `action_type`, `created_at`, `log_id`, `target_record_id`, `target_table`, `user_id` |
| `contacts` | `contact_email`, `contact_first`, `contact_id`, `contact_last`, `country_state`, `created_at`, `newsletter_opt_in`, `org_role`, `organization`, `phone` |
| `field_entries` | `client_submission_id`, `employees_count`, `entry_date`, `entry_id`, `entry_type`, `field_note`, `gps_accuracy_m`, `gps_captured_at`, `gps_lat`, `gps_long`, `hours_worked`, `monthly_revenue`, `people_served`, `project_id`, `recorded_by_user_id`, `review_note`, `review_status`, `reviewed_at`, `reviewed_by_user_id`, `site_id`, `submitted_at` |
| `field_project_assignments` | `assigned_at`, `assigned_by_user_id`, `assignment_id`, `project_id`, `unassigned_at`, `user_id` |
| `inquiries` | `ai_triage_status`, `assigned_owner_id`, `consent_to_contact`, `contact_id`, `first_response_at`, `follow_up_on`, `giving_range`, `inquiry_id`, `inquiry_status`, `inquiry_type`, `message`, `overdue_reminder_sent_at`, `source_page`, `submitted_at`, `triage_pillar`, `triage_review_status`, `triage_spam`, `triage_value`, `university_brief_id`, `university_name`, `university_program` |
| `inquiry_additional_contacts` | `additional_contact_id`, `email`, `full_name`, `inquiry_id`, `relationship` |
| `inquiry_emails` | `email_body`, `email_direction`, `email_from`, `email_id`, `email_logged_by`, `email_occurred_at`, `email_subject`, `email_to`, `inquiry_id`, `source_note_id` |
| `inquiry_notes` | `inquiry_id`, `internal_note`, `note_author_id`, `note_created_at`, `note_id`, `note_num` |
| `inquiry_pillars` | `inquiry_id`, `pillar_id` |
| `inquiry_support_types` | `inquiry_id`, `support_type` |
| `inquiry_triage_override_logs` | `field_name`, `final_value`, `inquiry_id`, `overridden_at`, `override_id`, `previous_value`, `suggested_value`, `user_id` |
| `media_consent` | `caption`, `consent_date`, `consent_given`, `consent_scope`, `consenter_name`, `entry_id`, `file_content_type`, `file_size_bytes`, `file_url`, `guardian_name`, `is_minor`, `media_id`, `media_num`, `photo_deleted_at`, `photo_expected`, `storage_key`, `withdrawn_at` |
| `pillars` | `pillar_description`, `pillar_id`, `pillar_name` |
| `project_hubs` | `area`, `created_at`, `created_by_user_id`, `hub_id`, `hub_name`, `is_active`, `latitude`, `location_name`, `longitude` |
| `project_photos` | `caption`, `photo_id`, `project_id`, `storage_key`, `uploaded_at`, `uploaded_by_user_id` |
| `project_sites` | `created_at`, `created_by_user_id`, `is_published`, `latitude`, `location_name`, `longitude`, `project_id`, `public_description`, `site_id`, `site_name`, `site_status`, `site_type`, `source_entry_id` |
| `projects_businesses` | `hub_id`, `pillar_id`, `project_area`, `project_id`, `project_is_published`, `project_lat`, `project_lng`, `project_location_name`, `project_name`, `project_public_description`, `project_public_status`, `project_start_date`, `self_sustaining_progress` |
| `roles` | `role_description`, `role_id`, `role_name` |
| `users` | `additional_field_access`, `cognito_sub`, `created_at`, `email`, `first_name`, `is_active`, `last_login_at`, `last_name`, `mfa_enabled`, `mfa_secret`, `password_hash`, `role_id`, `user_id` |
