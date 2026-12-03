const express = require("express");
const router = express.Router();
const fieldMediaStorage = require("./fieldMediaStorage");
router.use("/content", require("./aboutAdmin"));
router.use("/users-roles", require("./staffAccounts"));
router.use("/inquiries", require("./crm"));
const fieldProjects = require("./fieldProjectPreview");

const assignments = {
  "west-honiara-housing": { location: "West Honiara", staff: ["Mara", "Jonah"], status: "Active" },
  "white-river-water": { location: "White River", staff: ["Mara"], status: "Active" },
  "learning-together": { location: "Honiara", staff: ["Mara", "Lina"], status: "Active" },
  "women-in-business": { location: "Honiara", staff: ["Mara"], status: "Planning" }
};
const projects = fieldProjects.filter(({ slug }) => Object.hasOwn(assignments, slug))
  .map(project => ({ ...project, ...assignments[project.slug] }));

const reportProjects = async (db, filters) => {
  let q = db("projects_businesses as p").join("pillars as pil", "pil.pillar_id", "p.pillar_id")
    .leftJoin("field_entries as e", function () { this.on("e.project_id", "p.project_id").andOn("e.review_status", db.raw("?", ["approved"])); })
    .select("p.project_id", "p.project_name", "p.project_start_date", "p.self_sustaining_progress", "pil.pillar_name")
    .count("e.entry_id as approved_entries_count").sum("e.employees_count as employees_count").sum("e.hours_worked as hours_worked")
    .sum("e.monthly_revenue as monthly_revenue").sum("e.people_served as people_served").groupBy("p.project_id", "pil.pillar_name");
  if (filters.project) q.where("p.project_id", filters.project);
  if (filters.pillar) q.where("pil.pillar_name", filters.pillar);
  if (filters.start_date) q.where(function () { this.whereNull("e.entry_id").orWhere("e.entry_date", ">=", filters.start_date); });
  if (filters.end_date) q.where(function () { this.whereNull("e.entry_id").orWhere("e.entry_date", "<=", filters.end_date); });
  return q.orderBy("p.project_name");
};
const reportFilters = query => ({ project: /^\d+$/.test(String(query.project || "")) ? String(query.project) : "", pillar: ["Education", "Basic Human Needs", "Job Creation"].includes(query.pillar) ? query.pillar : "", start_date: /^\d{4}-\d{2}-\d{2}$/.test(query.start_date || "") ? query.start_date : "", end_date: /^\d{4}-\d{2}-\d{2}$/.test(query.end_date || "") ? query.end_date : "" });
router.get("/reports", async (req, res) => {
  const db = req.app.locals.db, filters = reportFilters(req.query);
  let rows = [], entries = [], projects = [], error = "";
  try {
    projects = await db("projects_businesses as p").join("pillars as pil", "pil.pillar_id", "p.pillar_id").select("p.project_id", "p.project_name", "pil.pillar_name").orderBy("p.project_name");
    rows = await reportProjects(db, filters);
    let q = db("field_entries as e").join("projects_businesses as p", "p.project_id", "e.project_id").leftJoin("users as r", "r.user_id", "e.recorded_by_user_id").leftJoin("users as a", "a.user_id", "e.reviewed_by_user_id").where("e.review_status", "approved")
      .select("e.entry_id", "e.entry_date", "p.project_name", "e.entry_type", "e.people_served", "e.employees_count", "e.hours_worked", "e.monthly_revenue", "r.first_name as recorder_first", "r.last_name as recorder_last", "a.first_name as approver_first", "a.last_name as approver_last").orderBy("e.entry_date", "desc").limit(100);
    if (filters.project) q.where("e.project_id", filters.project);
    if (filters.start_date) q.where("e.entry_date", ">=", filters.start_date);
    if (filters.end_date) q.where("e.entry_date", "<=", filters.end_date);
    if (filters.pillar) q.join("pillars as fp", "fp.pillar_id", "p.pillar_id").where("fp.pillar_name", filters.pillar);
    entries = await q;
  } catch (e) { error = "Report data is currently unavailable. Please try again later."; console.error("Report query failed:", e.code || e.name); }
  const sum = key => rows.reduce((n, row) => n + Number(row[key] || 0), 0);
  const totals = { revenue: sum("monthly_revenue"), employees: sum("employees_count"), hours: sum("hours_worked"), people: sum("people_served") };
  res.render("admin/project-reports", { title: "Projects Dashboard", filters, rows, entries, projects, totals, error, userRole: req.session.staff.role });
});
router.get("/reports/export", async (req, res) => {
  const db = req.app.locals.db, filters = reportFilters(req.query), user = req.session.staff;
  if (user.role !== "Admin") return res.status(403).send("Forbidden");
  try {
    const rows = await reportProjects(db, filters);
    const csvCell = value => { const safe = String(value ?? "").replace(/[\r\n]+/g, " "); return `"${safe.replaceAll('"', '""')}"`; };
    const csv = ["Project,Pillar,Launch Date,Approved Entries,Employees,Hours,Monthly Revenue,People Served", ...rows.map(row => [row.project_name,row.pillar_name,row.project_start_date,row.approved_entries_count,row.employees_count,row.hours_worked,row.monthly_revenue,row.people_served].map(csvCell).join(","))].join("\r\n");
    await db("audit_logs").insert({ user_id: user.id, action_type: "CSV export", target_table: "field_entries" });
    return res.type("text/csv").attachment("srca-approved-project-report.csv").send(csv);
  } catch (e) { console.error("Report export failed:", e.code || e.name); return res.status(503).send("Report export is temporarily unavailable."); }
});

router.get("/projects", (req, res) => {
  const pillars = [...new Set(projects.map(project => project.pillar))];
  const statuses = [...new Set(projects.map(project => project.status))];
  const pillar = pillars.includes(req.query.pillar) ? req.query.pillar : "";
  const status = statuses.includes(req.query.status) ? req.query.status : "";
  res.render("admin/projects", {
    title: "Projects", project: null, pillars, statuses, pillar, status,
    projects: projects.filter(project =>
      (!pillar || project.pillar === pillar) && (!status || project.status === status))
  });
});

router.get("/projects/:slug", (req, res) => {
  const project = projects.find(project => project.slug === req.params.slug);
  res.status(project ? 200 : 404).render("admin/projects", {
    title: project?.name ?? "Project not found", project, projects: null,
    latest: project?.reports.find(report => report.status === "Submitted")
  });
});

// Staff-facing pages are grouped here and mounted at /admin. These are page
// shells only; authentication, roles, and CRM data are intentionally absent.
const pages = [
  ["/", "dashboard", "Admin Dashboard"],
  ["/mfa", "mfa", "Multi-factor Verification"], ["/crm", "crm-list", "CRM Contacts"],
  ["/crm/:id", "crm-detail", "CRM Contact Details"],
  ["/media-consent", "media-consent", "Media Consent"]
];
// Each route/view pair maps beneath the /admin prefix to one staff workspace page.
pages.forEach(([route, view, title]) => router.get(route, (req, res) => res.render(`admin/${view}`, { title, id: req.params.id || "placeholder" })));

router.get("/field-review", (req, res) => res.render("admin/field-review", {
  title: "Field Entry Review",
  canReview: ["Admin", "Editor"].includes(req.session?.staff?.role)
}));

async function getReviewQueueEntries(db) {
  const rows = await db("field_entries as e")
    .join("projects_businesses as p", "p.project_id", "e.project_id")
    .leftJoin("users as u", "u.user_id", "e.recorded_by_user_id")
    .leftJoin("media_consent as mc", function () {
      this.on("mc.entry_id", "e.entry_id").andOn("mc.media_num", db.raw("?", [1]));
    })
    .select("e.entry_id", "e.entry_type", "e.entry_date", "e.people_served", "e.employees_count", "e.hours_worked", "e.monthly_revenue", "e.field_note", "e.review_status", "e.review_note", "e.submitted_at", "p.project_name", "u.first_name", "u.last_name", "mc.consenter_name", "mc.consent_date", "mc.is_minor", "mc.guardian_name", "mc.consent_scope")
    .select(db.raw("mc.file_url IS NOT NULL AS has_photo"))
    .orderBy("e.submitted_at", "desc");
  return rows.map(row => ({
    id: String(row.entry_id),
    type: row.entry_type === "story" ? "Community story" : ({ visit: "Project visit", "people served": "People served", "business metrics": "Business metrics" }[row.entry_type] || row.entry_type),
    label: row.entry_type === "visit" ? "VISIT" : row.entry_type === "people served" ? "PEOPLE" : row.entry_type === "business metrics" ? "METRICS" : "STORY",
    project: row.project_name,
    location: "",
    title: row.field_note?.slice(0, 72) || ({ visit: "Project visit", "people served": "People served update", "business metrics": "Business metrics update", story: "Community story" }[row.entry_type]),
    summary: row.field_note || "No additional notes provided.",
    submittedBy: [row.first_name, row.last_name].filter(Boolean).join(" ") || "Field staff",
    submitted: new Date(row.submitted_at).toLocaleString(),
    submittedAt: row.submitted_at,
    review: "Ready to review",
    status: row.review_status === "approved" ? "approved" : ["changes_requested", "rejected", "withdrawn"].includes(row.review_status) ? "followup" : "pending",
    requestNote: row.review_note || "",
    consent: row.review_status === "withdrawn" ? "Withdrawn" : row.consenter_name ? "Recorded" : row.entry_type === "story" ? "Needs checking" : "",
    hasPhoto: row.has_photo === true,
    detailTitle: row.entry_type === "story" ? "Story" : "Entry details",
    detail: row.field_note || "No notes provided.",
    fields: [
      ["Activity date", row.entry_date instanceof Date ? row.entry_date.toISOString().slice(0, 10) : String(row.entry_date).slice(0, 10)],
      ["People served", row.people_served ?? "Not reported"], ["Employees", row.employees_count ?? "Not reported"],
      ["Hours worked", row.hours_worked ?? "Not reported"], ["Monthly revenue", row.monthly_revenue ?? "Not reported"],
      ...(row.consenter_name ? [["Consent given by", row.consenter_name], ["Consent date", row.consent_date instanceof Date ? row.consent_date.toISOString().slice(0, 10) : String(row.consent_date).slice(0, 10)], ["Minor pictured or quoted", row.is_minor ? "Yes" : "No"], ["Guardian", row.guardian_name || "Not applicable"], ["Permission covers", row.consent_scope]] : [])
    ]
  }));
}

router.get("/field-review/data", async (req, res) => {
  const db = req.app.locals.db;
  if (!db) return res.status(503).json({ error: "Review records are unavailable because the database is not connected." });
  try {
    res.json({ entries: await getReviewQueueEntries(db) });
  } catch (error) {
    console.error("Field review list unavailable:", error.code || error.name);
    res.status(503).json({ error: "Review records are temporarily unavailable. Apply database/sql/add-field-review-workflow.sql and try again." });
  }
});

router.get("/field-review/:id/photo", async (req, res) => {
  const db = req.app.locals.db;
  if (!db || !/^\d+$/.test(req.params.id)) return res.sendStatus(404);
  try {
    const row = await db("media_consent").where({ entry_id: Number(req.params.id), media_num: 1 })
      .first("file_url", "storage_key", "file_content_type");
    if (!row || (!row.file_url && !row.storage_key)) return res.sendStatus(404);
    if (row.storage_key) {
      const stream = await fieldMediaStorage.createReadStream(row.storage_key);
      res.set({ "Content-Type": row.file_content_type || "image/jpeg", "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
      stream.on("error", error => {
        console.error("Field review photo stream failed:", error.code || error.name);
        if (!res.headersSent) res.sendStatus(404);
        else res.destroy(error);
      });
      return stream.pipe(res);
    }
    const match = row.file_url.match(/^data:(image\/(?:jpeg|png|webp));base64,([A-Za-z0-9+/]+=*)$/);
    if (match) {
      const image = Buffer.from(match[2], "base64");
      if (image.length > 900 * 1024) return res.sendStatus(413);
      res.set("X-Content-Type-Options", "nosniff");
      return res.type(match[1]).send(image);
    }
    let photoUrl;
    try { photoUrl = new URL(row.file_url); } catch { return res.sendStatus(404); }
    if (!["http:", "https:"].includes(photoUrl.protocol)) return res.sendStatus(404);
    res.redirect(302, photoUrl.toString());
  } catch (error) {
    console.error("Field review photo unavailable:", error.code || error.name);
    res.sendStatus(503);
  }
});

router.get("/field-review/:id", async (req, res) => {
  const db = req.app.locals.db;
  if (!db) return res.status(503).json({ error: "Review records are unavailable." });
  if (!/^\d+$/.test(req.params.id)) return res.sendStatus(400);
  try {
    const row = await db("media_consent").where({ entry_id: Number(req.params.id), media_num: 1 }).first("file_url as photo");
    if (!row) return res.sendStatus(404);
    res.json({ photo: row.photo || "" });
  } catch (error) {
    console.error("Field review detail unavailable:", error.code || error.name);
    res.status(503).json({ error: "The entry could not be loaded." });
  }
});

router.post("/field-review/:id/decision", async (req, res) => {
  const db = req.app.locals.db;
  const user = req.session?.staff;
  if (!db) return res.status(503).json({ error: "Review decisions are unavailable." });
  if (!user || !["Admin", "Editor"].includes(user.role)) return res.sendStatus(403);
  if (!/^\d+$/.test(req.params.id)) return res.sendStatus(400);
  const action = req.body?.action;
  const note = String(req.body?.note || "").trim();
  if (!["approve", "request_changes", "return_to_review"].includes(action) || (action === "request_changes" && (!note || note.length > 500))) {
    return res.status(400).json({ error: "Choose a review action and provide a short note when requesting changes." });
  }
  try {
    const entryId = Number(req.params.id);
    const current = await db("field_entries").where({ entry_id: entryId }).first("review_status", "entry_type");
    if (!current) return res.sendStatus(404);
    if (["approve", "request_changes"].includes(action) && !["pending", "changes_requested"].includes(current.review_status)) {
      return res.status(409).json({ error: "This entry is no longer waiting for review." });
    }
    if (action === "approve") {
      const consent = await db("media_consent").where({ entry_id: entryId }).whereNull("withdrawn_at").first("consenter_name", "file_url");
      if ((current.entry_type === "story" || consent?.file_url) && !consent?.consenter_name) {
        return res.status(409).json({ error: "This story or photo cannot be approved until its consent record is complete." });
      }
    }
    if (action === "return_to_review" && current.review_status !== "approved") return res.status(409).json({ error: "Only an approved entry can be returned to review." });
    const fields = action === "approve" ? { review_status: "approved", reviewed_by_user_id: user.id, reviewed_at: db.fn.now(), review_note: null }
      : action === "request_changes" ? { review_status: "changes_requested", reviewed_by_user_id: user.id, reviewed_at: db.fn.now(), review_note: note }
        : { review_status: "pending", reviewed_by_user_id: null, reviewed_at: null, review_note: null };
    await db.transaction(async trx => {
      await trx("field_entries").where({ entry_id: entryId }).update(fields);
      await trx("audit_logs").insert({ user_id: user.id, action_type: action === "approve" ? "Field entry approved" : action === "request_changes" ? "Field changes requested" : "Field entry returned to review", target_table: "field_entries", target_record_id: entryId });
    });
    res.json({ ok: true });
  } catch (error) {
    console.error("Field review decision failed:", error.code || error.name);
    res.status(503).json({ error: "The review decision could not be saved." });
  }
});

router.post("/field-review/:id/withdraw-consent", async (req, res) => {
  const db = req.app.locals.db;
  const user = req.session?.staff;
  if (!db) return res.status(503).json({ error: "Consent records are unavailable." });
  if (!user || !["Admin", "Editor"].includes(user.role)) return res.sendStatus(403);
  if (!/^\d+$/.test(req.params.id)) return res.sendStatus(400);
  try {
    const entryId = Number(req.params.id);
    const storageKey = await db.transaction(async trx => {
      const consent = await trx("media_consent").where({ entry_id: entryId }).whereNull("withdrawn_at").first("media_id", "storage_key");
      if (!consent) throw Object.assign(new Error("No active consent record was found."), { status: 404 });
      await trx("media_consent").where({ entry_id: entryId }).whereNull("withdrawn_at").update({ withdrawn_at: trx.fn.now() });
      await trx("field_entries").where({ entry_id: entryId }).update({ review_status: "withdrawn", review_note: "Consent withdrawn; removed from public display.", reviewed_by_user_id: user.id, reviewed_at: trx.fn.now() });
      await trx("audit_logs").insert({ user_id: user.id, action_type: "Story/photo consent withdrawn", target_table: "field_entries", target_record_id: entryId });
      return consent.storage_key;
    });
    if (storageKey) {
      try { await fieldMediaStorage.remove(storageKey); }
      catch (error) { console.error("Withdrawn field photo deletion failed:", error.code || error.name); }
    }
    res.json({ ok: true });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error("Consent withdrawal failed:", error.code || error.name);
    res.status(503).json({ error: "Consent could not be withdrawn." });
  }
});

router.get("/login", (_req, res) => res.redirect("/login"));

module.exports = router;
module.exports.getReviewQueueEntries = getReviewQueueEntries;
