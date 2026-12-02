const express = require("express");
const { renderPublic } = require("./aboutContent");

const router = express.Router();
const pillars = ["education", "basic-human-needs", "job-creation"];

// Each public URL maps directly to a small EJS page. Placeholder data is kept
// here until the site has approved content and data sources.
router.get("/", renderPublic("home"));
router.get("/about", renderPublic("about"));
router.get("/our-work", renderPublic("work-index", { pillars }));
router.get("/our-work/:pillar", (req, res) => {
  const { pillar } = req.params;
  if (!pillars.includes(pillar)) return res.status(404).render("public/not-found", { title: "Page not found" });
  res.render("public/work-pillar", { title: pillar.replaceAll("-", " "), pillar });
});
router.get("/impact-map", (req, res) => res.render("public/impact-map", { title: "Impact Map" }));
router.get("/our-businesses", renderPublic("businesses-index"));
router.get("/our-businesses/:slug", (req, res) => res.render("public/business-detail", { title: req.params.slug.replaceAll("-", " "), slug: req.params.slug }));
router.get("/accountability", (req, res) => res.render("public/accountability", { title: "Accountability" }));
router.get("/get-involved", renderPublic("get-involved"));
router.get("/university-projects", (req, res) => res.render("public/university-projects", { title: "University Projects" }));
router.get("/contact", (req, res) => {
  const inquiryTypes = ["donor", "funder", "university", "business", "volunteer", "other"];
  const requestedType = String(req.query.type || "").toLowerCase();
  res.render("public/contact", { title: "Contact", inquiryTypes, selectedType: inquiryTypes.includes(requestedType) ? requestedType : "" });
});
router.get("/privacy", (req, res) => res.render("public/privacy", { title: "Privacy Policy" }));

module.exports = router;
