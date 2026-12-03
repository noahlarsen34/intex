const defaults = {
  crmResponseSlaDays: 5,
  crmEmailSignature: "Solomon Rise & Care Association",
  inquiryAckSubject: "We received your SRCA inquiry",
  inquiryAckBody: "Thank you for getting in touch with Solomon Rise & Care Association. Our team will review your inquiry.",
  ownerAssignmentSubject: "New SRCA inquiry",
  ownerAssignmentBody: "Inquiry #{{inquiry_id}} from {{contact_name}} was assigned to you. Open the Admin portal and select Relationships to review it."
};

function environmentOwnerId() {
  const value = Number(process.env.CRM_DEFAULT_OWNER_ID);
  return Number.isInteger(value) && value > 0 && value <= 2147483647 ? value : null;
}

async function loadOperationalSettings(db) {
  const row = await db("app_settings").where("settings_id", 1).first();
  const defaultCrmOwnerId = row?.crm_default_owner_overridden
    ? row.crm_default_owner_id
    : row?.crm_default_owner_id ?? environmentOwnerId();
  return {
    defaultCrmOwnerId,
    crmResponseSlaDays: row?.crm_response_sla_business_days ?? defaults.crmResponseSlaDays,
    crmEmailSignature: row?.crm_email_signature ?? defaults.crmEmailSignature,
    inquiryAckSubject: row?.inquiry_ack_email_subject ?? defaults.inquiryAckSubject,
    inquiryAckBody: row?.inquiry_ack_email_body ?? defaults.inquiryAckBody,
    ownerAssignmentSubject: row?.owner_assignment_email_subject ?? defaults.ownerAssignmentSubject,
    ownerAssignmentBody: row?.owner_assignment_email_body ?? defaults.ownerAssignmentBody
  };
}

function renderEmailTemplate(template, values = {}) {
  return String(template || "").replace(/\{\{([a-z_]+)\}\}/gi, (_match, key) => String(values[key] ?? ""));
}

function appendSignature(message, signature) {
  const body = String(message || "").trimEnd();
  const signoff = String(signature || "").trim();
  return signoff ? `${body}\n\n${signoff}` : body;
}

module.exports = { defaults, loadOperationalSettings, renderEmailTemplate, appendSignature };
