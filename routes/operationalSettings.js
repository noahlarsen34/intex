const defaults = {
  crmResponseSlaDays: 5,
  crmEmailSignature: "Solomon Rise & Care Association",
  inquiryAckSubject: "We received your SR&C inquiry",
  inquiryAckBody: "Thank you for getting in touch with Solomon Rise & Care Association. Our team will review your inquiry.",
  ownerAssignmentSubject: "New SR&C inquiry",
  ownerAssignmentBody: "Inquiry #{{inquiry_id}} from {{contact_name}} was assigned to you. Open the Admin portal and select Relationships to review it.",
  crmResponseTemplates: {
    Donor: ["Thank you for your interest in supporting SR&C", "Hello {{first}},\n\nThank you for reaching out to Solomon Rise & Care Association and for your interest in supporting our work. We appreciate your generosity and would be glad to learn more about what matters to you.\n\nWould you be available for a brief conversation?\n\nWarm regards,"],
    Funder: ["Thank you for your funding inquiry", "Hello {{first}},\n\nThank you for considering Solomon Rise & Care Association for funding. We appreciate your interest in our work.\n\nWe would be happy to share more about our programs and discuss alignment with your priorities. Please let us know a convenient time to connect.\n\nWarm regards,"],
    University: ["Thank you for your university inquiry", "Hello {{first}},\n\nThank you for your interest in collaborating with Solomon Rise & Care Association. We appreciate your inquiry and the opportunity to explore student, research, or academic partnership possibilities.\n\nWe will review the details you shared and follow up about potential next steps.\n\nWarm regards,"],
    Business: ["Thank you for your business partnership inquiry", "Hello {{first}},\n\nThank you for reaching out to Solomon Rise & Care Association about a possible business partnership. We appreciate your interest in contributing to our work.\n\nWe would welcome a conversation to learn more about your ideas and explore possible next steps.\n\nWarm regards,"],
    "Volunteer/Mentor": ["Thank you for your interest in volunteering", "Hello {{first}},\n\nThank you for offering your time and skills to Solomon Rise & Care Association. We appreciate your interest in volunteering or mentoring.\n\nWe will review the information you shared and be in touch about opportunities that may be a good fit.\n\nWarm regards,"],
    Other: ["Thank you for contacting SR&C", "Hello {{first}},\n\nThank you for contacting Solomon Rise & Care Association. We appreciate you taking the time to share your inquiry.\n\nOur team will review your message and follow up with you about next steps.\n\nWarm regards,"]
  }
};
// Handles environment owner id.
function environmentOwnerId() {
  const value = Number(process.env.CRM_DEFAULT_OWNER_ID);
  return Number.isInteger(value) && value > 0 && value <= 2147483647 ? value : null;
}
// Loads operational settings.
async function loadOperationalSettings(db) {
  const row = await db("app_settings").where("settings_id", 1).first();
  const defaultCrmOwnerId = row?.crm_default_owner_overridden
    ? row.crm_default_owner_id
    : row?.crm_default_owner_id ?? environmentOwnerId();
  return {
    defaultCrmOwnerId,
    crmResponseSlaDays: row?.crm_response_sla_business_days ?? defaults.crmResponseSlaDays,
    crmEmailSignature: (row?.crm_email_signature ?? defaults.crmEmailSignature).replaceAll("SRCA", "SR&C"),
    inquiryAckSubject: (row?.inquiry_ack_email_subject ?? defaults.inquiryAckSubject).replaceAll("SRCA", "SR&C"),
    inquiryAckBody: (row?.inquiry_ack_email_body ?? defaults.inquiryAckBody).replaceAll("SRCA", "SR&C"),
    ownerAssignmentSubject: (row?.owner_assignment_email_subject ?? defaults.ownerAssignmentSubject).replaceAll("SRCA", "SR&C"),
    ownerAssignmentBody: (row?.owner_assignment_email_body ?? defaults.ownerAssignmentBody).replaceAll("SRCA", "SR&C"),
    crmResponseTemplates: Object.fromEntries(Object.entries(row?.crm_response_templates ?? defaults.crmResponseTemplates)
      .map(([type, content]) => [type, content.map(value => String(value).replaceAll("SRCA", "SR&C"))]))
  };
}
// Renders email template.
function renderEmailTemplate(template, values = {}) {
  return String(template || "").replace(/\{\{([a-z_]+)\}\}/gi, (_match, key) => String(values[key] ?? ""));
}
// Handles append signature.
function appendSignature(message, signature) {
  const body = String(message || "").trimEnd();
  const signoff = String(signature || "").trim();
  return signoff ? `${body}\n\n${signoff}` : body;
}

module.exports = { defaults, loadOperationalSettings, renderEmailTemplate, appendSignature };
