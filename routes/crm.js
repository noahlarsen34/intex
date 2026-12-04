const router = require("express").Router();
const multer = require("multer");
const { randomBytes } = require("node:crypto");
const { sendCrmEmail, sendCrmEmailWithAttachments } = require("./crmEmail");
const { day, isResponseOverdue } = require("./crmResponseDeadline");
const universityBriefs = require("./universityBriefs");
const { loadOperationalSettings, renderEmailTemplate, appendSignature } = require("./operationalSettings");

const types = ["Donor", "Funder", "University", "Business", "Volunteer/Mentor", "Other"];
const inquiryTypes = ["Donor", "Funder", "University", "Business", "Volunteer/Mentor", "Other"];
const statuses = ["New", "Contacted", "In conversation", "Partner/Donor", "Closed"];
const supportTypes = ["Funding", "Student projects", "Mentoring", "Expertise", "In-kind"];
const triagePillars = ["Education", "Basic Human Needs", "Job Creation"];
const triageValues = ["Low", "Medium", "High", "Very high", "Unsure"];
const base = "/admin/inquiries";
const text = (value, max) => typeof value === "string" ? value.trim().slice(0, max) : "";
const id = value => /^\d+$/.test(value || "") && Number(value) <= 2147483647 ? Number(value) : null;
const list = value => Array.isArray(value) ? value : value ? [value] : [];
const documentTypes = ["Annual reports", "Financial summaries", "Audit records", "Charitable registration documents", "Constitution and governing documents", "Governance policies", "Impact reports", "Project information", "Other"];
const documentReplyTemplates = Object.fromEntries(documentTypes.map(type => [type, [
  `Requested ${type.toLowerCase()} from SR&C`,
  `Hello {{name}},\n\nThank you for your request for {{document_type}}. Please find the requested document(s) attached.\n\nIf you have any trouble opening the files or need anything else, please reply to this email.\n\nKind regards,`
]]));
const documentUpload = multer({ storage: multer.memoryStorage(), limits: { files: 5, fileSize: 8 * 1024 * 1024 }, fileFilter: (_req, file, cb) => {
  cb(null, ["application/pdf", "application/vnd.openxmlformats-officedocument.wordprocessingml.document", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"].includes(file.mimetype));
} }).array("attachments", 5);

function responseDue(submittedAt, businessDays = 5) {
  const date = new Date(day.format(new Date(submittedAt)) + "T00:00:00Z");
  for (let weekdays = 0; weekdays < businessDays;) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) weekdays++;
  }
  return date.toISOString().slice(0, 10);
}

function owners(db) {
  return db("users as u").join("roles as r", "r.role_id", "u.role_id")
    .where("u.is_active", true).whereIn("r.role_name", ["Admin", "Editor"])
    .select("u.user_id", "u.first_name", "u.last_name", "u.email", "r.role_name").orderBy("u.first_name");
}

function records(db) {
  return db("inquiries as i").join("contacts as c", "c.contact_id", "i.contact_id")
    .leftJoin("users as u", "u.user_id", "i.assigned_owner_id")
    .select("i.*", "c.contact_first", "c.contact_last", "c.contact_email", "c.organization",
      "c.country_state", "c.phone", "c.org_role", db.raw("concat_ws(' ', u.first_name, u.last_name) as assigned_name"),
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

async function inbox(req, res, exportCsv = false) {
  const db = req.app.locals.db;
const operationalSettings = await loadOperationalSettings(db);
const filters = Object.fromEntries(
  ["type", "status", "pillar", "assigned", "q", "needs", "review", "brief"]
    .map(key => [key, text(req.query[key], 150)])
);

const query = records(db)
  .orderByRaw("CASE WHEN i.triage_review_status = 'pending' THEN 0 ELSE 1 END")
  .orderBy("i.submitted_at", "desc");

if (types.includes(filters.type)) query.where("i.inquiry_type", filters.type);
if (statuses.includes(filters.status)) query.where("i.inquiry_status", filters.status);
if (["pending", "approved", "rejected"].includes(filters.review)) {
  query.where("i.triage_review_status", filters.review);
}
if (universityBriefs.some(brief => brief.id === filters.brief)) {
  query.where("i.university_brief_id", filters.brief);
}
  if (filters.assigned === "unassigned") query.whereNull("i.assigned_owner_id");
  else if (id(filters.assigned)) query.where("i.assigned_owner_id", id(filters.assigned));
  if (id(filters.pillar)) query.whereExists(db("inquiry_pillars").whereRaw("inquiry_id = i.inquiry_id").where("pillar_id", id(filters.pillar)));
  if (filters.q) query.whereRaw(`position(lower(?) in lower(concat_ws(' ',
    CASE WHEN i.submitted_contact IS NULL THEN c.contact_first ELSE i.submitted_contact->>'contact_first' END,
    CASE WHEN i.submitted_contact IS NULL THEN c.contact_last ELSE i.submitted_contact->>'contact_last' END,
    CASE WHEN i.submitted_contact IS NULL THEN c.contact_email ELSE i.submitted_contact->>'contact_email' END,
    CASE WHEN i.submitted_contact IS NULL THEN c.organization ELSE i.submitted_contact->>'organization' END))) > 0`, [filters.q]);
  const today = day.format(new Date());
  let rows = (await query).map(row => ({
    ...row,
    ...row.submitted_contact,
    university_brief_title: universityBriefs.find(brief => brief.id === row.university_brief_id)?.title || "",
    overdue: isResponseOverdue(row, operationalSettings.crmResponseSlaDays, today),
    followUpDue: row.inquiry_status !== "Closed" && row.follow_up_date && row.follow_up_date <= today
  }));
  if (filters.needs === "attention") rows = rows.filter(row => row.overdue || row.followUpDue || !row.assigned_owner_id && row.inquiry_status === "New");
  rows.sort((a, b) => Number(b.overdue) - Number(a.overdue));
  if (exportCsv) {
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

router.get("/", (req, res) => inbox(req, res));
router.get("/export.csv", (req, res) => res.locals.isAdmin ? inbox(req, res, true) : res.sendStatus(403));

async function detail(req, res, error, emailValues = {}, submittedValues = {}) {
  const db = req.app.locals.db;
  const inquiryId = id(req.params.id);
  const row = inquiryId ? await records(db).where("i.inquiry_id", inquiryId).first() : null;
  if (req.params.id && !row) return res.sendStatus(404);
  const [staff, pillars, selected, support, notes, additional, history, triageOverrides, emails] = await Promise.all([
    owners(db), db("pillars").orderBy("pillar_name"),
    row ? db("inquiry_pillars").where("inquiry_id", inquiryId).pluck("pillar_id") : [],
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
  if (row) row.university_brief_title = universityBriefs.find(brief => brief.id === row.university_brief_id)?.title || "";
  const formValues = {
    first: submittedValues.first ?? row?.contact_first ?? "",
    last: submittedValues.last ?? row?.contact_last ?? "",
    email: submittedValues.email ?? row?.contact_email ?? "",
    phone: submittedValues.phone ?? row?.phone ?? "",
    organization: submittedValues.organization ?? row?.organization ?? "",
    org_role: submittedValues.org_role ?? row?.org_role ?? "",
    location: submittedValues.location ?? row?.country_state ?? "",
    type: submittedValues.type ?? row?.inquiry_type ?? "Other",
    status: submittedValues.status ?? row?.inquiry_status ?? "New",
    owner: submittedValues.owner ?? row?.assigned_owner_id ?? "",
    follow_up_on: submittedValues.follow_up_on ?? row?.follow_up_date ?? "",
    triage_pillar: submittedValues.triage_pillar ?? row?.triage_pillar ?? "Education",
    triage_value: submittedValues.triage_value ?? row?.triage_value ?? "Unsure",
    triage_spam: submittedValues.triage_spam ?? (row?.triage_spam ? "true" : "false"),
    message: submittedValues.message ?? row?.message ?? "",
    pillars: submittedValues.pillars ?? selected,
    support: submittedValues.support ?? support,
    responded: submittedValues.responded === true
  };
  const displayContact = row?.submitted_contact || row;
  res.render("admin/crm-record", { title: displayContact ? `${displayContact.contact_first} ${displayContact.contact_last}` : "Add relationship",
                                 row,
  owners: staff,
  pillars,
  selected,
  support,
  notes: visibleNotes,
  additional,
  history,
  emails,
  triageOverrides,
  error,
  formValues,
  emailValues: {
    from: emailValues.from || row?.contact_email || "",
    to: emailValues.to || process.env.CRM_EMAIL_FROM || "",
    subject: emailValues.subject || "",
    message: emailValues.message || ""
  },
  triagePillars,
  triageValues,
  dateInput: row?.follow_up_date || ""
});
}

router.get("/new", (req, res) => res.locals.canEdit ? detail(req, res) : res.sendStatus(403));
router.get("/:id", (req, res) => detail(req, res));

async function emailComposer(req, res, error = "", status = 200, values = {}) {
  const inquiryId = id(req.params.id);
  const row = inquiryId ? await records(req.app.locals.db).where("i.inquiry_id", inquiryId).first() : null;
  if (!row) return res.sendStatus(404);
  const operationalSettings = await loadOperationalSettings(req.app.locals.db);
  const responseTemplates = operationalSettings.crmResponseTemplates || {};
  const template = responseTemplates[row.inquiry_type] || responseTemplates.Other || ["Thank you for contacting SR&C", "Hello {{first}},\n\nThank you for contacting Solomon Rise & Care Association. Our team will review your inquiry and follow up.\n\nWarm regards,"];
  const displayContact = row.submitted_contact || row;
  const first = displayContact.contact_first || "there";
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

router.get("/:id/email", (req, res) => res.locals.canEdit
  ? emailComposer(req, res)
  : res.sendStatus(403));

router.post("/:id/email", async (req, res) => {
  if (!res.locals.canEdit) return res.sendStatus(403);
  const inquiryId = id(req.params.id);
  const subject = text(req.body.subject, 150);
  const message = text(req.body.message, 10000);
  if (!inquiryId || !subject || !message) {
    return emailComposer(req, res, "Enter both a subject and a message.", 422, { subject, message });
  }
  if (!process.env.CRM_EMAIL_FROM) {
    return emailComposer(req, res, "SRCA email sending is not configured. Ask the administrator to configure the verified CRM sender.", 503, { subject, message });
  }
  const row = await records(req.app.locals.db).where("i.inquiry_id", inquiryId).first();
  if (!row) return res.sendStatus(404);
  const operationalSettings = await loadOperationalSettings(req.app.locals.db);
  const signedMessage = appendSignature(message, operationalSettings.crmEmailSignature);
  const sent = await sendCrmEmail(row.contact_email, subject, signedMessage);
  if (!sent) {
    return emailComposer(req, res, "The email could not be sent. Check the SRCA email configuration and try again.", 502, { subject, message });
  }
  try {
    await req.app.locals.db.transaction(async trx => {
      if (!await trx("inquiries").where("inquiry_id", inquiryId).forUpdate().first()) return;
      await trx("inquiry_emails").insert({
        inquiry_id: inquiryId,
        email_direction: "outbound",
        email_from: process.env.CRM_EMAIL_FROM,
        email_to: row.contact_email,
        email_subject: subject,
        email_body: signedMessage,
        email_logged_by: req.session.staff.id
      });
    });
  } catch (error) {
    console.error("CRM sent email history could not be saved:", error.code || error.name);
    return emailComposer(req, res, "The email was sent, but its history record could not be saved. Check the email history before sending again.", 503, { subject, message });
  }
  res.redirect(303, `${base}/${inquiryId}#emails`);
});

router.post("/:id/emails/incoming", async (req, res) => {
  if (!res.locals.canEdit) return res.sendStatus(403);
  const inquiryId = id(req.params.id);
  const from = text(req.body.from, 255).toLowerCase();
  const to = text(req.body.to, 255).toLowerCase();
  const subject = text(req.body.subject, 255);
  const message = text(req.body.message, 10000);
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

router.post(["/new", "/:id/save"], async (req, res) => {
  const db = req.app.locals.db;
  const body = req.body;
  const inquiryId = id(req.params.id);
  if (req.params.id && !inquiryId) return res.sendStatus(404);
  const contact = {
    contact_first: text(body.first, 50), contact_last: text(body.last, 50),
    contact_email: text(body.email, 255).toLowerCase(), organization: text(body.organization, 150) || null,
    phone: text(body.phone, 30) || null, country_state: text(body.location, 100) || null,
    org_role: text(body.org_role, 100) || null
  };
  const fields = { inquiry_type: body.type, inquiry_status: body.status,
    triage_pillar: text(body.triage_pillar, 50) || null, triage_value: body.triage_value,
    triage_spam: body.triage_spam === "true", message: text(body.message, 10000),
    assigned_owner_id: id(body.owner), follow_up_on: text(body.follow_up_on, 10) || null };
  const pillars = [...new Set(list(body.pillars).map(id).filter(Boolean))];
  const support = [...new Set(list(body.support).filter(value => supportTypes.includes(value)))];
  const formValues = {
    first: contact.contact_first, last: contact.contact_last, email: contact.contact_email,
    phone: contact.phone || "", organization: contact.organization || "", org_role: contact.org_role || "",
    location: contact.country_state || "", type: fields.inquiry_type, status: fields.inquiry_status,
    owner: fields.assigned_owner_id || "", follow_up_on: text(body.follow_up_on, 10),
    triage_pillar: fields.triage_pillar, triage_value: fields.triage_value,
    triage_spam: body.triage_spam,
    message: fields.message, pillars, support, responded: body.responded === "on"
  };
  const reject = message => detail(req, res.status(422), message, {}, formValues);
  if (!contact.contact_first || !contact.contact_last || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(contact.contact_email) ||
    !types.includes(fields.inquiry_type) || !statuses.includes(fields.inquiry_status) || !fields.message ||
    (fields.triage_pillar && !triagePillars.includes(fields.triage_pillar)) || !triageValues.includes(fields.triage_value) ||
    !["true", "false"].includes(body.triage_spam) ||
    (fields.follow_up_on && !/^\d{4}-\d{2}-\d{2}$/.test(fields.follow_up_on))) return reject("Check the required fields and email address.");
  const owner = fields.assigned_owner_id ? await owners(db).where("u.user_id", fields.assigned_owner_id).first() : null;
  let saved;
  let notifyOwner;
  try {
    saved = await db.transaction(async trx => {
      const prior = inquiryId ? await trx("inquiries").where("inquiry_id", inquiryId).forUpdate().first() : null;
      if (inquiryId && !prior) return null;
      if (body.owner && !owner && (!prior || prior.assigned_owner_id !== fields.assigned_owner_id)) {
        return false;
      }
      let contactId = prior?.contact_id;
      if (prior) await trx("contacts").where("contact_id", contactId).update(contact);
      else {
        const existing = await trx("contacts").whereRaw("lower(contact_email) = ?", [contact.contact_email])
          .orderBy("contact_id").first("contact_id");
        if (existing) contactId = existing.contact_id;
        else {
          const [created] = await trx("contacts").insert(contact).onConflict("contact_email")
            .ignore().returning("contact_id");
          contactId = created?.contact_id ?? (await trx("contacts").where("contact_email", contact.contact_email).first()).contact_id;
        }
      }
      if (body.responded === "on" && !prior?.first_response_at) fields.first_response_at = trx.fn.now();
      const [record] = prior
        ? await trx("inquiries").where("inquiry_id", inquiryId).update(fields).returning("inquiry_id")
        : await trx("inquiries").insert({ ...fields, contact_id: contactId, source_page: "staff",
          consent_to_contact: false, ai_triage_status: "unavailable", triage_review_status: "approved" }).returning("inquiry_id");
      for (const [table, column, values] of [["inquiry_pillars", "pillar_id", pillars], ["inquiry_support_types", "support_type", support]]) {
        await trx(table).where("inquiry_id", record.inquiry_id).delete();
        if (values.length) await trx(table).insert(values.map(value => ({ inquiry_id: record.inquiry_id, [column]: value })));
      }
      if (prior?.ai_triage_status === "completed") {
        const priorOverrideRows = await trx("inquiry_triage_override_logs").where("inquiry_id", record.inquiry_id)
          .orderBy("overridden_at", "asc").orderBy("override_id", "asc").select("field_name", "suggested_value");
        const originalSuggestions = new Map();
        for (const override of priorOverrideRows) {
          if (!originalSuggestions.has(override.field_name)) originalSuggestions.set(override.field_name, override.suggested_value);
        }
        const overrideFields = [
          ["pillar", prior.triage_pillar, prior.triage_pillar, fields.triage_pillar],
          ["value", prior.triage_value, prior.triage_value, fields.triage_value],
          ["spam", prior.triage_spam, prior.triage_spam, fields.triage_spam],
          ["owner", prior.assigned_owner_id, prior.assigned_owner_id, fields.assigned_owner_id]
        ].filter(([, , previous, final]) => String(previous ?? "") !== String(final ?? ""));
        if (overrideFields.length) {
          await trx("inquiry_triage_override_logs").insert(overrideFields.map(([fieldName, suggested, previous, final]) => ({
            inquiry_id: record.inquiry_id, user_id: req.session.staff.id, field_name: fieldName,
            suggested_value: originalSuggestions.has(fieldName)
              ? originalSuggestions.get(fieldName)
              : suggested === null || suggested === undefined ? null : String(suggested),
            previous_value: previous === null || previous === undefined ? null : String(previous),
            final_value: final === null || final === undefined ? null : String(final)
          })));
        }
      }
      notifyOwner = owner && prior?.assigned_owner_id !== owner.user_id;
      return record.inquiry_id;
    });
  } catch (error) {
    if (error.code === "23505") return reject("This email already belongs to another contact. Open that contact’s record instead.");
    if (["22007", "22008", "23503"].includes(error.code)) return reject("Check the follow-up date and pillar selection.");
    throw error;
  }
  if (saved === false) return reject("Choose an active staff owner.");
  if (!saved) return res.sendStatus(404);
  if (notifyOwner) {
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

router.post("/:id/approve", async (req, res) => {
  if (!res.locals.canEdit) return res.sendStatus(403);
  const inquiryId = id(req.params.id);
  if (!inquiryId) return res.sendStatus(404);
  try {
    const result = await req.app.locals.db.transaction(async trx => {
      const inquiry = await trx("inquiries").where("inquiry_id", inquiryId).forUpdate()
        .first("triage_review_status");
      if (!inquiry) return "missing";
      if (inquiry.triage_review_status !== "pending") return "reviewed";
      await trx("inquiries").where("inquiry_id", inquiryId).update({ triage_review_status: "approved" });
      await trx("audit_logs").insert({
        user_id: req.session.staff.id, action_type: "Inquiry triage approved",
        target_table: "inquiries", target_record_id: inquiryId
      });
      return "approved";
    });
    if (result === "missing") return res.sendStatus(404);
    if (result === "reviewed") return res.status(409).send("This inquiry has already been reviewed.");
    return res.redirect(303, `${base}/${inquiryId}`);
  } catch (error) {
    console.error("Inquiry approval failed:", error.code || error.name);
    return res.status(503).send("The inquiry approval could not be saved.");
  }
});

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

router.post(["/:id/:kind", "/:id/:kind/:item"], async (req, res, next) => {
  if (req.params.id === "document-requests") return next();
  const { kind } = req.params;
  if (!["notes", "contacts"].includes(kind)) return res.sendStatus(404);
  const inquiryId = id(req.params.id);
  const itemId = id(req.params.item);
  if (!inquiryId || (req.params.item && !itemId)) return res.sendStatus(404);
  const isNote = kind === "notes";
  const remove = req.body.action === "delete";
  const actor = req.session.staff.id;
  const table = isNote ? "inquiry_notes" : "inquiry_additional_contacts";
  const values = isNote ? { internal_note: text(req.body.note, 5000) } : {
    full_name: text(req.body.name, 100), email: text(req.body.email, 255).toLowerCase(),
    relationship: text(req.body.relationship, 100) || null
  };
  if (!remove && (isNote ? !values.internal_note : !values.full_name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(values.email))) {
    return detail(req, res.status(422), "Enter a note or a contact name and valid email.");
  }
  if (remove && !itemId) return res.sendStatus(400);
  try {
    const result = await req.app.locals.db.transaction(async trx => {
      if (!await trx("inquiries").where("inquiry_id", inquiryId).forUpdate().first()) return 404;
      if (itemId) {
        const query = trx(table).where({ inquiry_id: inquiryId, [isNote ? "note_id" : "additional_contact_id"]: itemId });
        const item = await query.clone().first();
        if (!item) return 404;
        if (isNote && !res.locals.isAdmin && item.note_author_id !== actor) return 403;
        if (remove) await query.delete();
        else await query.update(values);
      } else {
        if (isNote) {
          const last = await trx(table).where("inquiry_id", inquiryId).max("note_num as last").first();
          Object.assign(values, { note_author_id: actor, note_num: Number(last.last || 0) + 1 });
        }
        await trx(table).insert({ ...values, inquiry_id: inquiryId });
      }
      return 303;
    });
    if (result !== 303) return res.sendStatus(result);
  } catch (error) {
    if (error.code === "23505") return detail(req, res.status(422), "That email is already an additional contact for this relationship.");
    throw error;
  }
  res.redirect(303, `${base}/${inquiryId}#${kind}`);
});

router.get("/document-requests/:id/respond", async (req, res) => {
  if (!res.locals.isAdmin) return res.sendStatus(403);
  const requestId = /^\d{1,18}$/.test(req.params.id) ? req.params.id : null;
  const request = requestId ? await req.app.locals.db("accountability_document_requests").where("request_id", requestId).first() : null;
  if (!request) return res.sendStatus(404);
  const template = documentReplyTemplates[request.requested] || documentReplyTemplates.Other;
  const fill = value => value.replaceAll("{{name}}", request.name).replaceAll("{{document_type}}", request.requested);
  res.render("admin/document-request-email", { title: "Respond to document request", request, token: req.session.crmToken,
    sender: process.env.CRM_EMAIL_FROM || "", subject: fill(template[0]), message: fill(template[1]), documentTypes,
    templates: Object.entries(documentReplyTemplates).map(([type, content]) => ({ type,
      subject: content[0].replaceAll("{{document_type}}", type),
      message: encodeURIComponent(content[1].replaceAll("{{name}}", request.name).replaceAll("{{document_type}}", type))
    })) });
});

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
