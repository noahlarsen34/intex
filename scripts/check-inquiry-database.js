const path = require("node:path");
require("dotenv").config({
  path: [path.join(__dirname, "../.env.local"), path.join(__dirname, "../.env")],
  quiet: true
});
const db = require("../db");

// Read-only checks for inquiry submission and the staff inquiry detail page.
// A successful SELECT 1 readiness check cannot detect missing migrations.
const requirements = [
  ["contacts", ["contact_id", "contact_first", "contact_last", "contact_email", "phone", "organization", "org_role", "country_state", "newsletter_opt_in"], "setup.sql"],
  ["inquiries", ["inquiry_id", "contact_id", "inquiry_type", "assigned_owner_id", "giving_range", "university_program", "message", "source_page", "consent_to_contact", "inquiry_status", "submitted_at"], "setup.sql"],
  ["inquiries", ["university_name"], "migrations/003_university_name.sql"],
  ["inquiries", ["submitted_contact"], "add-inquiry-submitted-contact.sql"],
  ["inquiries", ["university_brief_id"], "add-university-application-tracking.sql"],
  ["inquiries", ["triage_pillar", "triage_value", "triage_spam", "ai_triage_status", "triage_review_status"], "migrations/005_inquiry_ai_triage.sql"],
  ["inquiries", ["first_response_at", "follow_up_on"], "add-lite-crm.sql"],
  ["inquiries", ["contact_details"], "migrations/008_inquiry_contact_details.sql"],
  ["accountability_document_requests", ["request_id", "name", "email", "organization", "requested", "message", "status", "submitted_at"], "add-accountability-document-requests.sql"],
  ["pillars", ["pillar_id", "pillar_name"], "setup.sql"],
  ["inquiry_pillars", ["inquiry_id", "pillar_id"], "setup.sql"],
  ["inquiry_support_types", ["inquiry_id", "support_type"], "setup.sql"],
  ["users", ["user_id", "role_id", "first_name", "last_name", "email", "is_active"], "setup.sql"],
  ["roles", ["role_id", "role_name"], "setup.sql"],
  ["app_settings", ["settings_id", "crm_default_owner_id", "crm_default_owner_overridden", "crm_response_sla_business_days", "crm_email_signature", "inquiry_ack_email_subject", "inquiry_ack_email_body", "owner_assignment_email_subject", "owner_assignment_email_body"], "add-admin-operational-settings.sql"],
  ["inquiry_emails", ["email_id", "inquiry_id", "email_direction", "email_from", "email_to", "email_subject", "email_body", "email_occurred_at", "email_logged_by", "source_note_id"], "add-crm-email-history.sql"],
  ["inquiry_triage_override_logs", ["override_id", "inquiry_id", "field_name", "suggested_value", "final_value", "overridden_at"], "migrations/005_inquiry_ai_triage.sql"]
];
// Handles main.
async function main() {
  try {
    if (!db) throw Object.assign(new Error(), { code: "DATABASE_NOT_CONFIGURED" });
    const rows = await db("information_schema.columns")
      .where("table_schema", "public")
      .whereIn("table_name", [...new Set(requirements.map(([table]) => table))])
      .select("table_name", "column_name");
    const present = new Set(rows.map(row => `${row.table_name}.${row.column_name}`));
    const problems = [];
    for (const [table, columns, migration] of requirements) {
      const missing = columns.filter(column => !present.has(`${table}.${column}`));
      if (missing.length) problems.push(`Missing ${table}: ${missing.join(", ")} (database/sql/${migration})`);
    }
    if (present.has("pillars.pillar_name")) {
      const pillars = await db("pillars").pluck("pillar_name");
      const missing = ["Education", "Basic Human Needs", "Job Creation"].filter(name => !pillars.includes(name));
      if (missing.length) problems.push(`Missing pillar lookup values: ${missing.join(", ")}`);
    }
    if (problems.length) {
      console.error(problems.join("\n"));
      console.error("Review and apply the indicated additive migrations; do not rerun setup.sql on an existing database.");
      process.exitCode = 1;
    } else {
      console.log("Inquiry database checks passed (required columns and pillar lookup values).");
    }
  } catch (error) {
    // Database errors may contain credentials, SQL parameters, or personal data.
    console.error("Inquiry database check failed:", error.code || error.name);
    process.exitCode = 1;
  } finally {
    await db?.destroy();
  }
}

main();
