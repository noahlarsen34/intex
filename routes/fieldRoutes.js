const express = require("express");
const router = express.Router();

// Mobile field pages have their own router and header, separate from public
// and staff workflows; synchronization is represented only by placeholder UI.
// These routes use field-specific EJS views and are mounted beneath /field.
router.get("/", (req, res) => res.render("field/home", { title: "Field App" }));
const projects = require("./fieldProjectPreview");

router.get("/projects", (_req, res) => res.render("field/projects", {
  title: "Your projects", projects, project: null
}));
router.get("/projects/:slug", (req, res) => {
  const project = projects.find(({ slug }) => slug === req.params.slug);
  return res.status(project ? 200 : 404).render("field/projects", {
    title: project?.name ?? "Project not found", project, projects: null
  });
});
router.get("/new-entry", (req, res) => res.render("field/new-entry", { title: "New Field Entry" }));
router.get("/sync-queue", (req, res) => res.render("field/sync-queue", { title: "Sync Queue" }));

module.exports = router;
