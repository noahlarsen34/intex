const router = require("express").Router();
const { randomBytes } = require("node:crypto");
const { defaults, loadOperationalSettings } = require("./operationalSettings");
// Handles text.
const text = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";

router.use((req, res, next) => {
  if (req.session?.staff?.role !== "Admin") return res.sendStatus(403);
  res.set("Cache-Control", "no-store");
  req.session.settingsToken ??= randomBytes(32).toString("base64url");
  if (req.method === "POST" && req.body?.token !== req.session.settingsToken) return res.sendStatus(403);
  next();
});
// Loads page data.
async function loadPageData(db, values = {}) {
  const [settings, owners, auditHistory] = await Promise.all([
    loadOperationalSettings(db),
    db("users as u").join("roles as r", "r.role_id", "u.role_id")
      .where("u.is_active", true).whereIn("r.role_name", ["Admin", "Editor"])
      .select("u.user_id", "u.first_name", "u.last_name", "u.email").orderBy("u.first_name"),
    db("audit_logs as a").join("users as u", "u.user_id", "a.user_id")
      .select("a.log_id", "a.action_type", "a.target_table", "a.target_record_id", "a.created_at",
        "u.first_name", "u.last_name", "u.email")
      .orderBy("a.created_at", "desc").orderBy("a.log_id", "desc").limit(50)
  ]);
  return {
    settings: { ...settings, ...values,
      crmResponseTemplates: { ...defaults.crmResponseTemplates, ...(settings.crmResponseTemplates || {}), ...(values.crmResponseTemplates || {}) }
    }, owners, auditHistory,
    token: "", title: "Settings"
  };
}
// Renders settings.
async function renderSettings(req, res, error = "", status = 200, values = {}) {
  const db = req.app.locals.db;
  if (!db) return res.status(503).send("Settings are unavailable because the database is not connected.");
  try {
    const data = await loadPageData(db, values);
    data.token = req.session.settingsToken;
    data.error = error;
    data.success = req.query.saved === "1";
    return res.status(status).render("admin/settings", data);
  } catch (e) {
    console.error("Admin settings could not be loaded:", e.code || e.name);
    return res.status(503).send("Settings are unavailable. Apply the admin settings database migration and try again.");
  }
}
// Handles GET / through this router.
router.get("/", (req, res) => renderSettings(req, res));
// Handles POST / through this router.
router.post("/", async (req, res) => {
  const db = req.app.locals.db;
  if (!db) return res.status(503).send("Settings are unavailable because the database is not connected.");
  const ownerValue = text(req.body.default_crm_owner_id, 20);
  const ownerId = ownerValue && /^\d+$/.test(ownerValue) && Number(ownerValue) <= 2147483647
    ? Number(ownerValue) : null;
  const slaRaw = text(req.body.crm_response_sla_business_days, 3);
  const slaDays = /^\d+$/.test(slaRaw) ? Number(slaRaw) : NaN;
  const values = {
    defaultCrmOwnerId: ownerId,
    crmResponseSlaDays: Number.isInteger(slaDays) ? slaDays : defaults.crmResponseSlaDays,
    crmEmailSignature: text(req.body.crm_email_signature, 1000),
    inquiryAckSubject: text(req.body.inquiry_ack_email_subject, 150),
    inquiryAckBody: text(req.body.inquiry_ack_email_body, 5000),
    ownerAssignmentSubject: text(req.body.owner_assignment_email_subject, 150),
    ownerAssignmentBody: text(req.body.owner_assignment_email_body, 5000),
    crmResponseTemplates: Object.fromEntries(["Donor", "Funder", "University", "Business", "Volunteer/Mentor", "Other"].map(type => [type, [
      text(req.body[`crm_response_${type}_subject`], 150), text(req.body[`crm_response_${type}_body`], 5000)
    ]]))
  };
  if ((ownerValue && !ownerId) || (ownerId && !await db("users as u").join("roles as r", "r.role_id", "u.role_id")
    .where({ "u.user_id": ownerId, "u.is_active": true }).whereIn("r.role_name", ["Admin", "Editor"]).first("u.user_id"))) {
    return renderSettings(req, res, "Choose an active Admin or Editor as the default owner, or select no default owner.", 422, values);
  }
  if (!Number.isInteger(slaDays) || slaDays < 1 || slaDays > 30 || !values.inquiryAckSubject ||
    !values.inquiryAckBody || !values.ownerAssignmentSubject || !values.ownerAssignmentBody ||
    Object.values(values.crmResponseTemplates).some(([subject, body]) => !subject || !body)) {
    return renderSettings(req, res, "Set a response target from 1 to 30 business days and complete all email templates.", 422, values);
  }
  try {
    await db.transaction(async trx => {
      await trx("app_settings").insert({
        settings_id: 1,
        crm_default_owner_id: ownerId,
        crm_default_owner_overridden: true,
        crm_response_sla_business_days: slaDays,
        crm_email_signature: values.crmEmailSignature,
        inquiry_ack_email_subject: values.inquiryAckSubject,
        inquiry_ack_email_body: values.inquiryAckBody,
        owner_assignment_email_subject: values.ownerAssignmentSubject,
        owner_assignment_email_body: values.ownerAssignmentBody,
        crm_response_templates: JSON.stringify(values.crmResponseTemplates),
        updated_by_user_id: req.session.staff.id,
        updated_at: trx.fn.now()
      }).onConflict("settings_id").merge();
      await trx("audit_logs").insert({
        user_id: req.session.staff.id,
        action_type: "Admin settings updated",
        target_table: "app_settings",
        target_record_id: 1
      });
    });
  } catch (e) {
    console.error("Admin settings could not be saved:", e.code || e.name);
    return renderSettings(req, res, "Settings could not be saved. Check the values and try again.", 503, values);
  }
  res.redirect(303, "/admin/settings?saved=1");
});

module.exports = router;
