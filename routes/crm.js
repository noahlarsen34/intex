const router = require("express").Router();
const multer = require("multer");
const { randomBytes } = require("node:crypto");
const { sendCrmEmail, sendCrmEmailWithAttachments } = require("./crmEmail");
const { day, isResponseOverdue } = require("./crmResponseDeadline");
const universityBriefs = require("./universityBriefs");
const { findOrCreateContact, givingRanges } = require("./inquiryContacts");
const { loadOperationalSettings, renderEmailTemplate, appendSignature } = require("./operationalSettings");

const types = ["Donor", "Funder", "University", "Business", "Volunteer/Mentor", "Other"];
const statuses = ["Pending", "Contacted", "In conversation", "Partner/Donor", "Closed"];
const supportTypes = ["Funding", "Student projects", "Mentoring", "Expertise", "In-kind"];
const triagePillars = ["Education", "Basic Human Needs", "Job Creation"];
const triageValues = ["Low", "Medium", "High", "Very high", "Unsure"];
const reviewStatuses = ["pending", "approved", "rejected"];
const base = "/admin/inquiries";
// Handles text.
const text = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
// Handles id.
const id = value => /^\d+$/.test(value || "") && Number(value) <= 2147483647 ? Number(value) : null;
// Handles list.
const list = value => Array.isArray(value) ? value : value ? [value] : [];
const documentTypes = ["Annual reports", "Financial summaries", "Audit records", "Charitable registration documents", "Constitution and governing documents", "Governance policies", "Impact reports", "Project information", "Other"];
const documentReplyTemplates = Object.fromEntries(documentTypes.map(type => [type, [
  `Requested ${type.toLowerCase()} from SR&C`,
  `Hello {{name}},\n\nThank you for your request for {{document_type}}. Please find the requested document(s) attached.\n\nIf you have any trouble opening the files or need anything else, please reply to this email.\n\nKind regards,`
]]));
const documentUpload = multer({ storage: multer.memoryStorage(), limits: { files: 5, fileSize: 8 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  cb(null, ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"].includes(file.mimetype));
} }).array("attachments", 5);
// Handles response due.
function responseDue(submittedAt, businessDays = 5) {
  const date = new Date(day.format(new Date(submittedAt)) + "T00:00:00Z");
  for (let weekdays = 0; weekdays < businessDays;) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) weekdays++;
  }
  return date.toISOString().slice(0, 10);
}
// Handles owners.
function owners(db) {
  return db("users as u").join("roles as r", "r.role_id", "u.role_id")
    .where("u.is_active", true).whereIn("r.role_name", ["Admin", "Editor"])
    .select("u.user_id", "u.first_name", "u.last_name", "u.email", "r.role_name").orderBy("u.first_name");
}
// Handles records.
function records(db) {
  return db("inquiries as i").join("contacts as linked", "linked.contact_id", "i.contact_id")
    // Use the linked contact as the baseline for pre-migration records.
    .joinRaw("cross join lateral jsonb_populate_record(linked, coalesce(i.contact_details, nullif(to_jsonb(i)->'submitted_contact', 'null'::jsonb))) as c")
    .leftJoin("users as u", "u.user_id", "i.assigned_owner_id")
    .select("i.*", "c.contact_first", "c.contact_last", "c.contact_email", "c.organization",
      "c.country_state", "c.phone", "c.org_role", "c.newsletter_opt_in", db.raw("concat_ws(' ', u.first_name, u.last_name) as assigned_name"),
      db.raw("to_char(i.follow_up_on, 'YYYY-MM-DD') as follow_up_date"),
      db.raw(`(select string_agg(p.pillar_name, ', ' order by p.pillar_name)
        from inquiry_pillars ip join pillars p using (pillar_id) where ip.inquiry_id = i.inquiry_id) as pillars`));
}

router.use((req, res, next) => {
  const role = req.session?.staff?.role;
  if (!["Admin", "Editor", "Viewer"].includes(role)) return res.sendStatus(403);
  res.set("Cache-Control", "no-store");
  res.locals.isAdmin = role === "Admin";
  res.locals.canEdit = role !== "Viewer";
  if (req.method === "POST" && (!res.locals.canEdit || !req.session.crmToken ||
    (!req.is("multipart/form-data") && req.body?.token !== req.session.crmToken))) return res.sendStatus(403);
  if (!req.app.locals.db) return res.status(503).send("The CRM database is unavailable.");
  req.session.crmToken ??= randomBytes(32).toString("base64url");
  Object.assign(res.locals, { base, types, statuses, supportTypes, token: req.session.crmToken, actor: req.session.staff.id });
  next();
});
// Handles inbox.
async function inbox(req, res, exportCsv = false) {
  const db = req.app.locals.db;
const operationalSettings = await loadOperationalSettings(db);
const filters = Object.fromEntries(
  ["type", "status", "pillar", "assigned", "q", "needs", "review", "brief"]
    .map(key => [key, text(req.query[key], 150)])
);
if (filters.status === "New") filters.status = "Pending"; // Existing dashboard bookmarks.

const query = records(db)
  .orderByRaw("CASE WHEN i.triage_review_status = 'pending' THEN 0 ELSE 1 END")
  .orderBy("i.submitted_at", "desc");

if (types.includes(filters.type)) query.where("i.inquiry_type", filters.type);
if (statuses.includes(filters.status)) query.where("i.inquiry_status", filters.status);
if (reviewStatuses.includes(filters.review)) {
  query.where("i.triage_review_status", filters.review);
}
if (universityBriefs.some(brief => brief.id === filters.brief)) {
  query.where("i.university_brief_id", filters.brief);
}
  if (filters.assigned === "unassigned") query.whereNull("i.assigned_owner_id");
  else if (id(filters.assigned)) query.where("i.assigned_owner_id", id(filters.assigned));
  if (id(filters.pillar)) query.whereExists(db("inquiry_pillars").whereRaw("inquiry_id = i.inquiry_id").where("pillar_id", id(filters.pillar)));
  if (filters.q) query.whereRaw(`position(lower(?) in lower(concat_ws(' ',
    c.contact_first, c.contact_last, c.contact_email, c.organization))) > 0`, [filters.q]);
  const today = day.format(new Date());
  let rows = (await query).map(row => ({
    ...row,
    university_brief_title: universityBriefs.find(brief => brief.id === row.university_brief_id)?.title || "",
    overdue: isResponseOverdue(row, operationalSettings.crmResponseSlaDays, today),
    followUpDue: row.inquiry_status !== "Closed" && row.follow_up_date && row.follow_up_date <= today
  }));
  if (filters.needs === "attention") rows = rows.filter(row => row.overdue || row.followUpDue || !row.assigned_owner_id && row.inquiry_status === "Pending");
  rows.sort((a, b) => Number(b.overdue) - Number(a.overdue));
  if (exportCsv) {
    // Handles cell.
    const cell = value => {
      let str = String(value ?? "");
      if (/^[\s\u0000-\u001f]*[=+@-]|^[\t\r\n]/.test(str)) str = "'" + str;
      return '"' + str.replaceAll('"', '""') + '"';
    };
    const data = rows.map(row => [row.contact_first, row.contact_last, row.contact_email, row.organization,
      row.inquiry_type, row.pillars, row.triage_value, row.triage_spam ? "Yes" : "No", row.triage_review_status,
      row.inquiry_status, row.assigned_name, row.submitted_at.toISOString(), row.message]);
    return res.attachment("srca-crm.csv").type("text/csv").send([
      ["First name", "Last name", "Email", "Organization", "Type", "Pillars", "Likely value", "Spam", "Review", "Status", "Owner", "Received", "Message"],
      ...data
    ].map(row => row.map(cell).join(",")).join("\r\n"));
  }
  const [staff, pillars] = await Promise.all([owners(db), db("pillars").orderBy("pillar_name")]);
  let documentRequests = [], documentRequestError = null;
  if (res.locals.isAdmin) {
    try {
      documentRequests = await db("accountability_document_requests")
        .select("request_id", "name", "email", "organization", "requested", "message", "status", "submitted_at")
        .orderBy("submitted_at", "desc");
    } catch (error) {
      documentRequestError = "Document requests are currently unavailable.";
      console.error("Admin document requests query failed:", error.code || error.name);
    }
  }
  res.render("admin/inquiries", { title: "Review Inquiry Forms", rows, filters, owners: staff, pillars, universityBriefs,
    responseSlaDays: operationalSettings.crmResponseSlaDays,
    documentRequests, documentRequestError,
    exportQuery: new URLSearchParams(filters).toString() });
}
// Handles GET / through this router.
router.get("/", (req, res) => inbox(req, res));
// Handles GET /export.csv through this router.
router.get("/export.csv", (req, res) => res.locals.isAdmin ? inbox(req, res, true) : res.sendStatus(403));
// Handles detail.
async function detail(req, res, error, emailValues = {}, submittedValues = {}) {
  const db = req.app.locals.db;
  const inquiryId = id(req.params.id);
  const row = inquiryId ? await records(db).where("i.inquiry_id", inquiryId).first() : null;
  if (req.params.id && !row) return res.sendStatus(404);
  if (row && /\/edit\/?$/i.test(req.path)) {
    const [staff, pillars, selectedPillars, support] = await Promise.all([
      owners(db), db("pillars").orderBy("pillar_name"),
      db("inquiry_pillars").where("inquiry_id", inquiryId).pluck("pillar_id"),
      db("inquiry_support_types").where("inquiry_id", inquiryId).pluck("support_type")
    ]);
    return res.render("admin/crm-record", {
      title: "Edit inquiry", row, editing: true, error, owners: staff, pillars,
      triagePillars, triageValues, givingRanges, universityBriefs, reviewStatuses,
      formValues: {
        first: row.contact_first, last: row.contact_last, email: row.contact_email,
        phone: row.phone, organization: row.organization, org_role: row.org_role, location: row.country_state,
        type: row.inquiry_type, status: row.inquiry_status, owner: row.assigned_owner_id,
        follow_up_on: row.follow_up_date, giving_range: row.giving_range, university_name: row.university_name,
        university_program: row.university_program, university_brief_id: row.university_brief_id,
        triage_pillar: row.triage_pillar, triage_value: row.triage_value, triage_spam: String(row.triage_spam),
        triage_review_status: row.triage_review_status, message: row.message, pillars: selectedPillars, support,
        consent_to_contact: row.consent_to_contact, newsletter_opt_in: row.newsletter_opt_in,
        ...submittedValues
      }
    });
  }
  const [staff, pillars, support, notes, additional, history, triageOverrides, emails] = await Promise.all([
    owners(db), row ? [] : db("pillars").orderBy("pillar_name"),
    row ? db("inquiry_support_types").where("inquiry_id", inquiryId).pluck("support_type") : [],
    row ? db("inquiry_notes as n").join("users as u", "u.user_id", "n.note_author_id")
      .where("n.inquiry_id", inquiryId).select("n.*", "u.first_name", "u.last_name").orderBy("n.note_num", "desc") : [],
    row ? db("inquiry_additional_contacts").where("inquiry_id", inquiryId).orderBy("full_name") : [],
    row ? db("inquiries").where("contact_id", row.contact_id).whereNot("inquiry_id", inquiryId)
      .select("inquiry_id", "submitted_at", "inquiry_type", "inquiry_status").orderBy("submitted_at", "desc") : [],
    row ? db("inquiry_triage_override_logs as t").join("users as u", "u.user_id", "t.user_id")
      .where("t.inquiry_id", inquiryId)
      .select("t.*", "u.first_name", "u.last_name").orderBy("t.overridden_at", "desc") : [],
    row ? db("inquiry_emails as e").leftJoin("users as u", "u.user_id", "e.email_logged_by")
      .where("e.inquiry_id", inquiryId).select("e.*", db.raw("concat_ws(' ', u.first_name, u.last_name) as logged_by_name"))
      .orderBy("e.email_occurred_at", "desc").orderBy("e.email_id", "desc") : []
  ]);
  const visibleNotes = notes.filter(note => !note.internal_note.startsWith("Email sent to "));
  const formValues = row ? {
    type: submittedValues.type ?? row.inquiry_type,
    owner: submittedValues.owner ?? String(row.assigned_owner_id ?? ""),
    triage_pillar: submittedValues.triage_pillar ?? row.triage_pillar ?? "",
    triage_value: submittedValues.triage_value ?? row.triage_value,
    triage_spam: submittedValues.triage_spam ?? String(row.triage_spam),
    triage_review_status: submittedValues.triage_review_status ?? row.triage_review_status
  } : {
    first: "", last: "", email: "", phone: "", organization: "", org_role: "", location: "",
    type: "Other", status: "Pending", owner: "", follow_up_on: "", giving_range: "",
    university_name: "", university_program: "", university_brief_id: "", triage_pillar: "Education",
    triage_value: "Unsure", triage_spam: "false", message: "", pillars: [], support: [], responded: false,
    ...submittedValues
  };
  res.render("admin/crm-record", {
    title: row ? `${row.contact_first} ${row.contact_last}` : "Add relationship",
    row, editing: false, owners: staff, pillars, support, notes: visibleNotes, additional, history, emails,
    triageOverrides, error, formValues, triagePillars, triageValues, givingRanges, universityBriefs, reviewStatuses,
    emailValues: {
      from: emailValues.from || row?.contact_email || "",
      to: emailValues.to || process.env.CRM_EMAIL_FROM || "",
      subject: emailValues.subject || "",
      message: emailValues.message || ""
    }
  });
}
// Handles GET /new through this router.
router.get("/new", (req, res) => res.locals.canEdit ? detail(req, res) : res.sendStatus(403));
router.get("/:id/edit", (req, res) => res.locals.isAdmin ? detail(req, res) : res.sendStatus(403));
router.get("/:id", (req, res) => detail(req, res));

router.all("/:id/email", async (req, res, next) => {
  if (!res.locals.canEdit) return res.sendStatus(403);
  const inquiryId = id(req.params.id);
  const row = inquiryId ? await records(req.app.locals.db).where("i.inquiry_id", inquiryId).first() : null;
  if (!row) return res.sendStatus(404);
  if (row.triage_review_status !== "approved") {
    return res.status(403).send("An admin must approve the inquiry before you can email this contact.");
  }
  res.locals.row = row;
  next();
});
// Handles email composer.
async function emailComposer(req, res, error = "", status = 200, values = {}) {
  const row = res.locals.row;
  const operationalSettings = await loadOperationalSettings(req.app.locals.db);
  const responseTemplates = operationalSettings.crmResponseTemplates || {};
  const template = responseTemplates[row.inquiry_type] || responseTemplates.Other || ["Thank you for contacting SR&C", "Hello {{first}},\n\nThank you for contacting Solomon Rise & Care Association. Our team will review your inquiry and follow up.\n\nWarm regards,"];
  const displayContact = row;
  const first = displayContact.contact_first || "there";
  // Handles fill.
  const fill = value => value.replaceAll("{{first}}", first);
  return res.status(status).render("admin/crm-email", {
    title: `Email ${displayContact.contact_first} ${displayContact.contact_last}`,
    row,
    sender: process.env.CRM_EMAIL_FROM || "",
    signature: operationalSettings.crmEmailSignature,
    error,
    subject: values.subject ?? fill(template[0]),
    message: values.message ?? fill(template[1]),
    responseTemplates: inquiryTypes.map(name => { const content = responseTemplates[name] || responseTemplates.Other || template; return { name, subject: fill(content[0]), message: encodeURIComponent(fill(content[1])) }; }),
    selectedTemplate: inquiryTypes.includes(row.inquiry_type) ? row.inquiry_type : "Other"
  });
}
// Handles GET /:id/email through this router.
router.get("/:id/email", (req, res) => emailComposer(req, res));
// Handles POST /:id/email through this router.
router.post("/:id/email", async (req, res) => {
  const row = res.locals.row;
  const inquiryId = row.inquiry_id;
  const subject = text(req.body.subject, 150);
  const message = text(req.body.message, 10000);
  if (!subject || !message) {
    return emailComposer(req, res, "Enter both a subject and a message.", 422, { subject, message });
  }
  if (!process.env.CRM_EMAIL_FROM) {
    return emailComposer(req, res, "SRCA email sending is not configured. Ask the administrator to configure the verified CRM sender.", 503, { subject, message });
  }
  const operationalSettings = await loadOperationalSettings(req.app.locals.db);
  const signedMessage = appendSignature(message, operationalSettings.crmEmailSignature);
  let sent = false;
  try {
    const status = await req.app.locals.db.transaction(async trx => {
      const review = await trx("inquiries").where("inquiry_id", inquiryId).forUpdate().first("triage_review_status");
      if (!review) return 404;
      if (review.triage_review_status !== "approved") return 403;
      sent = await sendCrmEmail(row.contact_email, subject, signedMessage);
      if (!sent) return 502;
      await trx("inquiries").where("inquiry_id", inquiryId).update({
        first_response_at: trx.raw("coalesce(first_response_at, current_timestamp)"),
        inquiry_status: trx.raw("case when inquiry_status = 'Pending' then 'Contacted' else inquiry_status end")
      });
      await trx("inquiry_emails").insert({
        inquiry_id: inquiryId,
        email_direction: "outbound",
        email_from: process.env.CRM_EMAIL_FROM,
        email_to: row.contact_email,
        email_subject: subject,
        email_body: signedMessage,
        email_logged_by: req.session.staff.id
      });
      return 303;
    });
    if (status === 502) return emailComposer(req, res, "The email could not be sent. Check the SRCA email configuration and try again.", 502, { subject, message });
    if (status !== 303) return res.sendStatus(status);
  } catch (error) {
    if (!sent) throw error;
    console.error("CRM sent email history could not be saved:", error.code || error.name);
    return emailComposer(req, res, "The email was sent, but its history record could not be saved. Check the email history before sending again.", 503, { subject, message });
  }
  res.redirect(303, `${base}/${inquiryId}#emails`);
});
// Handles POST /:id/emails/incoming through this router.
router.post("/:id/emails/incoming", async (req, res) => {
  if (!res.locals.canEdit) return res.sendStatus(403);
  const inquiryId = id(req.params.id);
  const from = text(req.body.from, 255).toLowerCase();
  const to = text(req.body.to, 255).toLowerCase();
  const subject = text(req.body.subject, 255);
  const message = text(req.body.message, 10000);
  // Handles valid email.
  const validEmail = value => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value);
  if (!inquiryId) return res.sendStatus(404);
  if (!validEmail(from) || !validEmail(to) || !subject || !message) {
    return detail(req, res.status(422), "Enter valid From and To addresses, a subject, and the message.", { from, to, subject, message });
  }
  try {
    const exists = await req.app.locals.db("inquiries").where("inquiry_id", inquiryId).first("inquiry_id");
    if (!exists) return res.sendStatus(404);
    await req.app.locals.db("inquiry_emails").insert({
      inquiry_id: inquiryId, email_direction: "inbound", email_from: from, email_to: to,
      email_subject: subject, email_body: message, email_logged_by: req.session.staff.id
    });
  } catch (error) {
    console.error("CRM incoming email could not be logged:", error.code || error.name);
    return detail(req, res.status(503), "The received email could not be added to the history. Please try again.", { from, to, subject, message });
  }
  res.redirect(303, `${base}/${inquiryId}#emails`);
});

router.post(["/new", "/:id/edit"], async (req, res) => {
  const editing = req.params.id !== undefined;
  if (editing && !res.locals.isAdmin) return res.sendStatus(403);
  const inquiryId = id(req.params.id);
  if (editing && !inquiryId) return res.sendStatus(404);
  const db = req.app.locals.db;
  const body = req.body;
  const contact = {
    contact_first: text(body.first, 50), contact_last: text(body.last, 50),
    contact_email: text(body.email, 255).toLowerCase(), organization: text(body.organization, 150) || null,
    phone: text(body.phone, 30) || null, country_state: text(body.location, 100) || null,
    org_role: text(body.org_role, 100) || null
  };
  const fields = { inquiry_type: body.type, inquiry_status: body.status === "New" ? "Pending" : body.status,
    triage_pillar: text(body.triage_pillar, 50) || null, triage_value: body.triage_value,
    triage_spam: body.triage_spam === "true", message: text(body.message, 10000),
    assigned_owner_id: id(body.owner), follow_up_on: text(body.follow_up_on, 10) || null };
  for (const [key, length] of [["giving_range", 50], ["university_name", 150], ["university_program", 150], ["university_brief_id", 32]]) {
    if (Object.hasOwn(body, key)) fields[key] = text(body[key], length) || null;
  }
  const pillars = [...new Set(list(body.pillars).map(id).filter(Boolean))];
  const support = [...new Set(list(body.support).filter(value => supportTypes.includes(value)))];
  if (fields.inquiry_type !== "University") {
    fields.university_name = fields.university_program = fields.university_brief_id = null;
  }
  if (!support.includes("Funding")) fields.giving_range = null;
  const formValues = {
    first: contact.contact_first, last: contact.contact_last, email: contact.contact_email,
    phone: contact.phone || "", organization: contact.organization || "", org_role: contact.org_role || "",
    location: contact.country_state || "", type: fields.inquiry_type, status: fields.inquiry_status,
    owner: fields.assigned_owner_id || "", follow_up_on: text(body.follow_up_on, 10),
    triage_pillar: fields.triage_pillar, triage_value: fields.triage_value,
    triage_spam: body.triage_spam,
    giving_range: body.giving_range, university_name: body.university_name,
    university_program: body.university_program, university_brief_id: body.university_brief_id,
    message: fields.message, pillars, support, responded: body.responded === "on",
    triage_review_status: body.triage_review_status,
    consent_to_contact: body.consent_to_contact === "on", newsletter_opt_in: body.newsletter_opt_in === "on"
  };
  // Handles reject.
  const reject = message => detail(req, res.status(422), message, {}, formValues);
  if (!contact.contact_first || !contact.contact_last || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.contact_email) ||
    !types.includes(fields.inquiry_type) || !statuses.includes(fields.inquiry_status) || !fields.message ||
    (fields.triage_pillar && !triagePillars.includes(fields.triage_pillar)) || !triageValues.includes(fields.triage_value) ||
    !["true", "false"].includes(body.triage_spam) || (editing && !reviewStatuses.includes(body.triage_review_status)) ||
    (fields.follow_up_on && !/^\d{4}-\d{2}-\d{2}$/.test(fields.follow_up_on))) return reject("Check the required fields and email address.");
  const owner = fields.assigned_owner_id ? await owners(db).where("u.user_id", fields.assigned_owner_id).first() : null;
  let saved;
  try {
    saved = await db.transaction(async trx => {
      if (fields.giving_range && !givingRanges.includes(fields.giving_range)) return "invalid-selection";
      if (fields.university_brief_id && !universityBriefs.some(brief => brief.id === fields.university_brief_id)) return "invalid-selection";
      if (editing) {
        const prior = await trx("inquiries").where("inquiry_id", inquiryId).forUpdate().first();
        if (!prior) return null;
        if (body.owner && !owner && prior.assigned_owner_id !== fields.assigned_owner_id) return false;
        const contactId = await findOrCreateContact(trx, contact);
        const changes = {
          ...fields, contact_id: contactId, contact_details: { ...contact, newsletter_opt_in: formValues.newsletter_opt_in },
          consent_to_contact: formValues.consent_to_contact, triage_review_status: body.triage_review_status
        };
        await trx("inquiries").where("inquiry_id", inquiryId).update(changes);
        for (const [table, column, values] of [["inquiry_pillars", "pillar_id", pillars], ["inquiry_support_types", "support_type", support]]) {
          await trx(table).where("inquiry_id", inquiryId).del();
          if (values.length) await trx(table).insert(values.map(value => ({ inquiry_id: inquiryId, [column]: value })));
        }
        await auditTriage(trx, inquiryId, req.session.staff.id, prior, changes, true);
        await trx("audit_logs").insert({ user_id: req.session.staff.id, action_type: "Inquiry edited",
          target_table: "inquiries", target_record_id: inquiryId });
        return inquiryId;
      }
      if (body.owner && !owner) return false;
      const reportingContact = body.responded === "on" || fields.inquiry_status === "Contacted";
      if (reportingContact) fields.first_response_at = trx.fn.now();
      if (reportingContact && fields.inquiry_status === "Pending") fields.inquiry_status = "Contacted";
      const contactId = await findOrCreateContact(trx, contact);
      const [record] = await trx("inquiries").insert({
        ...fields, contact_id: contactId, contact_details: { ...contact, newsletter_opt_in: false },
        source_page: "staff", consent_to_contact: false, ai_triage_status: "unavailable", triage_review_status: "approved"
      }).returning("inquiry_id");
      for (const [table, column, values] of [["inquiry_pillars", "pillar_id", pillars], ["inquiry_support_types", "support_type", support]]) {
        if (values.length) await trx(table).insert(values.map(value => ({ inquiry_id: record.inquiry_id, [column]: value })));
      }
      return record.inquiry_id;
    });
  } catch (error) {
    if (error.code === "23505") return reject("This email already belongs to another contact. Open that contact’s record instead.");
    if (["22007", "22008", "23503"].includes(error.code)) return reject("Check the follow-up date and pillar selection.");
    throw error;
  }
  if (saved === false) return reject("Choose an active staff owner.");
  if (saved === "invalid-selection") return reject("Choose a listed giving range or university brief.");
  if (!saved) return res.sendStatus(404);
  if (owner && !editing) {
    const operationalSettings = await loadOperationalSettings(db);
    await sendCrmEmail(owner.email,
      renderEmailTemplate(operationalSettings.ownerAssignmentSubject, {
        inquiry_id: saved, contact_name: `${contact.contact_first} ${contact.contact_last}`
      }),
      appendSignature(renderEmailTemplate(operationalSettings.ownerAssignmentBody, {
        inquiry_id: saved, contact_name: `${contact.contact_first} ${contact.contact_last}`
      }), operationalSettings.crmEmailSignature));
  }
  res.redirect(303, `${base}/${saved}`);
});

async function auditTriage(trx, inquiryId, actor, prior, changes, includeSuggestions) {
  if (prior.ai_triage_status === "completed" && includeSuggestions) {
    const overrides = [];
    for (const [field, column] of [
      ["pillar", "triage_pillar"], ["value", "triage_value"], ["spam", "triage_spam"], ["owner", "assigned_owner_id"]
    ]) {
      if (!Object.hasOwn(changes, column)) continue;
      if (prior[column] === changes[column]) continue;
      const original = await trx("inquiry_triage_override_logs")
        .where({ inquiry_id: inquiryId, field_name: field })
        .orderBy("overridden_at").orderBy("override_id").first("suggested_value");
      const previous = prior[column] == null ? null : String(prior[column]);
      overrides.push({
        inquiry_id: inquiryId, user_id: actor, field_name: field,
        suggested_value: original ? original.suggested_value : previous,
        previous_value: previous, final_value: changes[column] == null ? null : String(changes[column])
      });
    }
    if (overrides.length) await trx("inquiry_triage_override_logs").insert(overrides);
  }
  if (changes.triage_review_status !== prior.triage_review_status) {
    await trx("audit_logs").insert({ user_id: actor, action_type: "Inquiry triage " + changes.triage_review_status,
      target_table: "inquiries", target_record_id: inquiryId });
  }
}

router.post(["/:id/save", "/:id/approve"], async (req, res) => {
  if (!res.locals.isAdmin) return res.sendStatus(403);
  const inquiryId = id(req.params.id);
  if (!inquiryId) return res.sendStatus(404);
  const body = req.body;
  const approve = /\/approve\/?$/i.test(req.path);
  // The older approval button submits only the token. Keep its saved suggestions.
  const approveSaved = approve && Object.keys(body).every(key => key === "token");
  const reviewStatus = approve ? "approved" : body.triage_review_status;
  const ownerId = body.owner === "" ? null : id(body.owner);
  const eligibleOwners = await owners(req.app.locals.db);
  const existing = await req.app.locals.db("inquiries").where("inquiry_id", inquiryId).first("assigned_owner_id");
  if (!existing) return res.sendStatus(404);
  const validOwner = body.owner === "" || (ownerId !== null &&
    (eligibleOwners.some(owner => owner.user_id === ownerId) || ownerId === existing.assigned_owner_id));
  const validSuggestions = (body.triage_pillar === "" || triagePillars.includes(body.triage_pillar)) &&
    triageValues.includes(body.triage_value) && ["true", "false"].includes(body.triage_spam) &&
    types.includes(body.type) && validOwner;
  if (!reviewStatuses.includes(reviewStatus) || (!approveSaved && !validSuggestions)) {
    return detail(req, res.status(422), "Choose a valid inquiry type, assigned staff member, pillar, likely value, spam flag, and review status.", {}, body);
  }

  const saved = await req.app.locals.db.transaction(async trx => {
    const prior = await trx("inquiries").where("inquiry_id", inquiryId).forUpdate().first();
    if (!prior) return false;
    const changes = { triage_review_status: reviewStatus };
    if (!approveSaved) {
      changes.inquiry_type = body.type;
      changes.assigned_owner_id = ownerId;
      changes.triage_pillar = body.triage_pillar || null;
      changes.triage_value = body.triage_value;
      changes.triage_spam = body.triage_spam === "true";
    }
    await trx("inquiries").where("inquiry_id", inquiryId).update(changes);
    await auditTriage(trx, inquiryId, req.session.staff.id, prior, changes, !approveSaved);
    return true;
  });
  if (!saved) return res.sendStatus(404);
  res.redirect(303, base + "/" + inquiryId);
});
// Handles POST /:id/first-response through this router.
router.post("/:id/first-response", async (req, res) => {
  const inquiryId = id(req.params.id);
  if (!inquiryId) return res.sendStatus(404);
  const count = await req.app.locals.db("inquiries").where({ inquiry_id: inquiryId, triage_review_status: "approved" })
    .whereNull("first_response_at").update({
      first_response_at: req.app.locals.db.fn.now(),
      inquiry_status: req.app.locals.db.raw("case when inquiry_status = 'Pending' then 'Contacted' else inquiry_status end")
    });
  if (!count) return res.status(409).send("Only an approved inquiry awaiting its first response can be marked contacted.");
  res.redirect(303, base + "/" + inquiryId);
});
// Handles POST /:id/delete through this router.
router.post("/:id/delete", async (req, res) => {
  if (!res.locals.isAdmin) return res.sendStatus(403);
  const deleted = await req.app.locals.db.transaction(async trx => {
    const record = await trx("inquiries").where("inquiry_id", id(req.params.id)).forUpdate().first();
    if (!record) return false;
    await trx("contacts").where("contact_id", record.contact_id).forUpdate().first();
    if (!await trx("inquiries").where("inquiry_id", record.inquiry_id).delete()) return false;
    await trx("contacts").where("contact_id", record.contact_id)
      .whereNotExists(trx("inquiries").where("contact_id", record.contact_id)).delete();
    return true;
  });
  if (!deleted) return res.sendStatus(404);
  res.redirect(303, base);
});

router.post(["/:id/notes", "/:id/notes/:item"], async (req, res) => {
  const inquiryId = id(req.params.id);
  const itemId = id(req.params.item);
  if (!inquiryId || (req.params.item && !itemId)) return res.sendStatus(404);
  const remove = req.body.action === "delete";
  const actor = req.session.staff.id;
  const note = text(req.body.note, 5000);
  if (remove && !itemId) return res.sendStatus(400);
  if (!remove && !note) return detail(req, res.status(422), "Enter a note.");
  const result = await req.app.locals.db.transaction(async trx => {
    if (!await trx("inquiries").where("inquiry_id", inquiryId).forUpdate().first()) return 404;
    const notes = trx("inquiry_notes").where("inquiry_id", inquiryId);
    if (itemId) {
      const query = notes.where("note_id", itemId);
      const item = await query.clone().first();
      if (!item) return 404;
      if (!res.locals.isAdmin && item.note_author_id !== actor) return 403;
      if (remove) await query.delete();
      else await query.update({ internal_note: note });
    } else {
      const last = await notes.max("note_num as last").first();
      await trx("inquiry_notes").insert({ inquiry_id: inquiryId, internal_note: note,
        note_author_id: actor, note_num: Number(last.last || 0) + 1 });
    }
    return 303;
  });
  if (result !== 303) return res.sendStatus(result);
  res.redirect(303, base + "/" + inquiryId + "#notes");
});
// Handles GET /document-requests/:id/respond through this router.
router.get("/document-requests/:id/respond", async (req, res) => {
  if (!res.locals.isAdmin) return res.sendStatus(403);
  const requestId = /^\d{1,18}$/.test(req.params.id) ? req.params.id : null;
  const request = requestId ? await req.app.locals.db("accountability_document_requests").where("request_id", requestId).first() : null;
  if (!request) return res.sendStatus(404);
  const template = documentReplyTemplates[request.requested] || documentReplyTemplates.Other;
  // Handles fill.
  const fill = value => value.replaceAll("{{name}}", request.name).replaceAll("{{document_type}}", request.requested);
  res.render("admin/document-request-email", { title: "Respond to document request", request, token: req.session.crmToken,
    sender: process.env.CRM_EMAIL_FROM || "", subject: fill(template[0]), message: fill(template[1]), documentTypes,
    templates: Object.entries(documentReplyTemplates).map(([type, content]) => ({ type,
      subject: content[0].replaceAll("{{document_type}}", type),
      message: encodeURIComponent(content[1].replaceAll("{{name}}", request.name).replaceAll("{{document_type}}", type))
    })) });
});
// Handles POST /document-requests/:id/respond through this router.
router.post("/document-requests/:id/respond", (req, res, next) => {
  if (!res.locals.isAdmin || req.body?.token !== req.session.crmToken) return res.sendStatus(403);
  documentUpload(req, res, error => error ? res.status(400).send(error.code === "LIMIT_FILE_SIZE" ? "Each attachment must be 8 MB or smaller." : "Use up to five PDF, DOCX, or XLSX attachments.") : next());
}, async (req, res) => {
  const requestId = /^\d{1,18}$/.test(req.params.id) ? req.params.id : null;
  const db = req.app.locals.db;
  const request = requestId ? await db("accountability_document_requests").where("request_id", requestId).first() : null;
  if (!request) return res.sendStatus(404);
  const subject = text(req.body.subject, 150), message = text(req.body.message, 10000);
  const files = req.files || [];
  if (!subject || !message || !files.length || files.some(file => !file.mimetype.match(/^(application\/pdf|application\/vnd\.openxmlformats-officedocument\.(wordprocessingml\.document|spreadsheetml\.sheet))$/)) || files.reduce((sum, file) => sum + file.size, 0) > 7 * 1024 * 1024) {
    return res.status(422).send("Enter a subject and message, attach at least one PDF, DOCX, or XLSX file, and keep total attachments under 7 MB.");
  }
  if (!process.env.CRM_EMAIL_FROM) return res.status(503).send("SR&C email sending is not configured.");
  const settings = await loadOperationalSettings(db);
  const body = appendSignature(message, settings.crmEmailSignature);
  if (!await sendCrmEmailWithAttachments(request.email, subject, body, files)) return res.status(502).send("The email could not be sent. Check SES configuration and try again.");
  await db("accountability_document_requests").where("request_id", requestId).update({ status: "completed" });
  res.redirect(303, `${base}?documentsent=1#document-requests`);
});

module.exports = router;
