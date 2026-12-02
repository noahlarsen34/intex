const express = require("express");
const router = express.Router();
router.use("/content", require("./aboutAdmin"));
router.use("/users-roles", require("./staffAccounts"));
const fieldProjects = require("./fieldProjectPreview");

const assignments = {
  "west-honiara-housing": { location: "West Honiara", staff: ["Mara", "Jonah"], status: "Active" },
  "white-river-water": { location: "White River", staff: ["Mara"], status: "Active" },
  "learning-together": { location: "Honiara", staff: ["Mara", "Lina"], status: "Active" },
  "women-in-business": { location: "Honiara", staff: ["Mara"], status: "Planning" }
};
const projects = fieldProjects.filter(({ slug }) => Object.hasOwn(assignments, slug))
  .map(project => ({ ...project, ...assignments[project.slug] }));

router.get("/inquiries", async (req, res) => {
  const filters = { type: String(req.query.type || ""), status: String(req.query.status || ""), pillar: String(req.query.pillar || ""), assigned: String(req.query.assigned || "") };
  let rows = [], owners = [];
  const db = req.app.locals.db;
  if (db) try {
    const q = db("inquiries as i").join("contacts as c", "c.contact_id", "i.contact_id").leftJoin("users as u", "u.user_id", "i.assigned_owner_id")
      .select("i.inquiry_id", "i.inquiry_type", "i.inquiry_status", "i.message", "i.submitted_at", "c.contact_first", "c.contact_last", "c.contact_email", "c.organization", "c.country_state", db.raw("concat_ws(' ', u.first_name, u.last_name) as assigned_name")).orderBy("i.submitted_at", "desc");
    if (["Donor", "Funder", "University", "Business", "Volunteer/Mentor", "Other"].includes(filters.type)) q.where("i.inquiry_type", filters.type);
    if (["New", "Contacted", "In conversation", "Partner/Donor", "Closed"].includes(filters.status)) q.where("i.inquiry_status", filters.status);
    if (filters.assigned === "unassigned") q.whereNull("i.assigned_owner_id"); else if (/^\d+$/.test(filters.assigned)) q.where("i.assigned_owner_id", Number(filters.assigned));
    if (["Education", "Basic Human Needs", "Job Creation"].includes(filters.pillar)) {
      q.whereExists(function () {
        this.select(db.raw("1")).from("inquiry_pillars as ip").join("pillars as p", "p.pillar_id", "ip.pillar_id")
          .whereRaw("ip.inquiry_id = i.inquiry_id").where("p.pillar_name", filters.pillar);
      });
    }
    rows = await q; owners = await db("users").where("is_active", true).select("user_id", "first_name", "last_name");
    for (const row of rows) {
      row.pillars = (await db("inquiry_pillars as ip").join("pillars as p", "p.pillar_id", "ip.pillar_id").where("ip.inquiry_id", row.inquiry_id).pluck("p.pillar_name")).join(", ");
      const submitted = new Date(row.submitted_at);
      let businessDays = 0;
      for (let day = new Date(submitted); day < new Date(); day.setDate(day.getDate() + 1)) {
        if (day.getDay() !== 0 && day.getDay() !== 6) businessDays++;
      }
      row.overdue = row.inquiry_status === "New" && businessDays >= 5;
    }
  } catch (error) { console.error("Inquiry list unavailable:", error.code || error.name); }
  res.render("admin/inquiries", { title: "Inquiry Requests", filters, rows, owners });
});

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
  res.render("admin/project-reports", { title: "Project Performance & Impact Reports", filters, rows, entries, projects, totals, error, userRole: req.session.staff.role });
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
  ["/crm/:id", "crm-detail", "CRM Contact Details"], ["/field-review", "field-review", "Field Entry Review"],
  ["/media-consent", "media-consent", "Media Consent"]
];
// Each route/view pair maps beneath the /admin prefix to one staff workspace page.
pages.forEach(([route, view, title]) => router.get(route, (req, res) => res.render(`admin/${view}`, { title, id: req.params.id || "placeholder" })));

router.get("/field-review", (_req, res) => res.render("admin/field-review", {
  title: "Field Entry Review"
}));

router.get("/login", (_req, res) => res.redirect("/login"));

module.exports = router;
