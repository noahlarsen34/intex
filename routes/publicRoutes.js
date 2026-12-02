const express = require("express");
const { pages, renderPublic, pageLocals: { pillars, inquiryTypes } } = require("./aboutContent");

const router = express.Router();
// Shared public templates use this route to mark the current navigation item.
router.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.navigationDefaults = pages.navigation.defaults;
  next();
});
// Keep these public URL slugs aligned with the homepage cards and the pillar
// lookup values used by the database schema.

// Each public URL maps directly to a small EJS page. Placeholder data is kept
// here until the site has approved content and data sources.
router.get("/", renderPublic("home"));
router.get("/about", renderPublic("about"));
router.get("/our-work", renderPublic("work-index", { pillars }));
router.get("/our-work/:pillar", (req, res) => {
  const { pillar } = req.params;
  // Reject unlisted slugs so links cannot invent a focus area that the site lacks.
  if (!pillars.includes(pillar)) return res.status(404).render("public/not-found", { title: "Page not found" });
  return renderPublic("work-pillar", { title: pillar.replaceAll("-", " "), pillar })(req, res);
});
router.get("/impact-map", renderPublic("impact-map"));
router.get("/our-businesses", renderPublic("businesses-index"));
router.get("/our-businesses/:slug", (req, res) =>
  renderPublic("business-detail", { title: req.params.slug.replaceAll("-", " "), slug: req.params.slug })(req, res));
router.get("/impact", renderPublic("impact"));
router.get("/accountability", (_req, res) => res.redirect(301, "/impact"));
router.get("/get-involved", renderPublic("get-involved"));
router.get("/university-projects", renderPublic("universities"));
router.get("/contact", (req, res) => {
  // Calls to action can preselect an inquiry type through ?type=...
  const requestedType = String(req.query.type || "").toLowerCase();
  return renderPublic("contact", { selectedType: inquiryTypes.includes(requestedType) ? requestedType : "" })(req, res);
});
router.get("/privacy", renderPublic("privacy"));

module.exports = router;
