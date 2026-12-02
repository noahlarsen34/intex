const express = require("express");

const router = express.Router();
// Shared public templates use this route to mark the current navigation item.
router.use((req, res, next) => {
  res.locals.currentPath = req.path;
  next();
});
// Keep these public URL slugs aligned with the homepage cards and the pillar
// lookup values used by the database schema.
const pillars = ["education", "basic-human-needs", "job-creation"];

// Each public URL maps directly to a small EJS page. Placeholder data is kept
// here until the site has approved content and data sources.
// Public information pages render their matching EJS templates in views/public.
router.get("/", (req, res) => res.render("public/home", { title: "Home" }));
router.get("/about", (req, res) => res.render("public/about", { title: "About SR&C" }));
router.get("/our-work", (req, res) => res.render("public/work-index", { title: "Our Work", pillars }));
router.get("/our-work/:pillar", (req, res) => {
  const { pillar } = req.params;
  // Reject unlisted slugs so links cannot invent a focus area that the site lacks.
  if (!pillars.includes(pillar)) return res.status(404).render("public/not-found", { title: "Page not found" });
  res.render("public/work-pillar", { title: pillar.replaceAll("-", " "), pillar });
});
router.get("/impact-map", (req, res) => res.render("public/impact-map", { title: "Impact Map" }));
router.get("/our-businesses", (req, res) => res.render("public/businesses-index", { title: "Our Businesses" }));
router.get("/our-businesses/:slug", (req, res) => res.render("public/business-detail", { title: req.params.slug.replaceAll("-", " "), slug: req.params.slug }));
router.get("/impact", (req, res) => res.render("public/accountability", { title: "Impact & Accountability" }));
router.get("/accountability", (_req, res) => res.redirect(301, "/impact"));
router.get("/get-involved", (req, res) => res.render("public/get-involved", { title: "Get Involved" }));
router.get("/university-projects", (req, res) => res.render("public/university-projects", { title: "University Projects" }));
router.get("/contact", (req, res) => {
  // Calls to action can preselect an inquiry type through ?type=...
  const inquiryTypes = ["donor", "funder", "university", "business", "volunteer", "other"];
  const requestedType = String(req.query.type || "").toLowerCase();
  res.render("public/contact", { title: "Contact", inquiryTypes, selectedType: inquiryTypes.includes(requestedType) ? requestedType : "" });
});
router.get("/privacy", (req, res) => res.render("public/privacy", { title: "Privacy Policy" }));

module.exports = router;
