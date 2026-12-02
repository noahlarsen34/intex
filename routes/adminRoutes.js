const express = require("express");
const router = express.Router();
const fieldProjects = require("./fieldProjectPreview");

const assignments = {
  "west-honiara-housing": { location: "West Honiara", staff: ["Mara", "Jonah"], status: "Active" },
  "white-river-water": { location: "White River", staff: ["Mara"], status: "Active" },
  "learning-together": { location: "Honiara", staff: ["Mara", "Lina"], status: "Active" },
  "women-in-business": { location: "Honiara", staff: ["Mara"], status: "Planning" }
};
const projects = fieldProjects.filter(({ slug }) => Object.hasOwn(assignments, slug))
  .map(project => ({ ...project, ...assignments[project.slug] }));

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
  ["/content", "content-manager", "Content Manager"], ["/media-consent", "media-consent", "Media Consent"],
  ["/users-roles", "users-roles", "Users and Roles"]
];
// Each route/view pair maps beneath the /admin prefix to one staff workspace page.
pages.forEach(([route, view, title]) => router.get(route, (req, res) => res.render(`admin/${view}`, { title, id: req.params.id || "placeholder" })));

router.get("/login", (_req, res) => res.redirect("/login"));

module.exports = router;
