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
const projectBriefs = [
  { id: "SRCA-UNI-01", title: "Offline-First Field Data Sync & Compression Optimization", pillars: ["Job Creation", "Education"], status: "Open", disciplines: "Information Systems, Computer Science", timeline: "1 Semester", problem: "Field teams often work with intermittent connectivity, making timely and reliable data synchronization difficult. SRCA needs a lightweight approach that preserves accurate records while reducing data use.", deliverables: ["Assess current field data and connectivity workflows", "Prototype and document an offline-first sync and compression approach", "Recommend a small pilot with privacy and reliability measures"] },
  { id: "SRCA-UNI-02", title: "Solar-Powered Village Water Filtration Monitoring System", pillars: ["Basic Human Needs"], status: "Open", disciplines: "Civil or Mechanical Engineering, Environmental Science", timeline: "1–2 Semesters", problem: "Community water systems need practical ways to track filter condition and basic performance where grid power and connectivity may be limited.", deliverables: ["Define locally maintainable water quality and filter monitoring indicators", "Design a solar-powered monitoring concept and field test plan", "Provide a maintenance guide and bill of materials"] },
  { id: "SRCA-UNI-03", title: "Micro-Enterprise Supply Chain & Coconut Oil Cost-Accounting Model", pillars: ["Job Creation"], status: "Open", disciplines: "Supply Chain, Accounting, Business Analytics", timeline: "1 Semester", problem: "Small producers need clearer visibility into sourcing, production costs, inventory, and pricing to make sound operating decisions.", deliverables: ["Map a representative coconut oil supply chain with local partner input", "Build a simple cost-accounting and inventory model", "Prepare a user guide and practical recommendations"] },
  { id: "SRCA-UNI-04", title: "Bilingual Solomon Islands Pijin & English Digital Literacy Curriculum", pillars: ["Education"], status: "In Progress", disciplines: "Education, Instructional Design, Linguistics", timeline: "1 Semester", problem: "Learners benefit from accessible digital literacy materials that reflect local language, context, and available devices.", deliverables: ["Review learner needs and relevant digital skills", "Develop a bilingual lesson sequence and accessible learning materials", "Create an educator guide and evaluation approach"] }
];
router.get("/university-projects", (req, res, next) => {
  renderPublic("universities", {
    pageTitle: "University Project Board: Applied Student Capstone & Research Briefs",
    pillars: ["Education", "Basic Human Needs", "Job Creation"], projectBriefs
  })(req, res).catch(next);
});
router.get("/contact", (req, res) => {
  // Calls to action can preselect an inquiry type through ?type=...
  const requestedType = String(req.query.type || "").toLowerCase();
  const project = String(req.query.project || "").slice(0, 200);
  return renderPublic("contact", { selectedType: inquiryTypes.includes(requestedType) ? requestedType : "", project })(req, res);
});
router.get("/privacy", renderPublic("privacy"));

module.exports = router;
