const express = require("express");
const router = express.Router();
router.use("/content", require("./aboutAdmin"));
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
    rows = await q; owners = await db("users").where("is_active", true).select("user_id", "first_name", "last_name");
    for (const row of rows) {
      row.pillars = (await db("inquiry_pillars as ip").join("pillars as p", "p.pillar_id", "ip.pillar_id").where("ip.inquiry_id", row.inquiry_id).pluck("p.pillar_name")).join(", ");
      row.overdue = row.inquiry_status === "New" && Date.now() - new Date(row.submitted_at).getTime() > 7 * 86400000;
    }
  } catch (error) { console.error("Inquiry list unavailable:", error.code || error.name); }
  res.render("admin/inquiries", { title: "Inquiry Requests", filters, rows, owners });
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
  ["/media-consent", "media-consent", "Media Consent"],
  ["/users-roles", "users-roles", "Users and Roles"]
];
// Each route/view pair maps beneath the /admin prefix to one staff workspace page.
pages.forEach(([route, view, title]) => router.get(route, (req, res) => res.render(`admin/${view}`, { title, id: req.params.id || "placeholder" })));

router.get("/login", (_req, res) => res.redirect("/login"));

module.exports = router;
