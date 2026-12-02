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
  const selectedType = inquiryTypes.includes(requestedType) ? requestedType : "";
  const showForm = req.query.step === "form" && Boolean(selectedType);
  let sourcePage = "/contact";
  const requestedSource = String(req.query.source_page || "");
  if (["/", "/get-involved", "/impact", "/our-work", "/university-projects", "/our-businesses", "/about"].includes(requestedSource)) {
    sourcePage = requestedSource;
  }
  try {
    const referrer = new URL(req.get("referer"));
    if (sourcePage === "/contact" && referrer.host === req.get("host")) sourcePage = referrer.pathname;
  } catch {}
  res.render("public/contact", {
    title: "Contact", inquiryTypes, selectedType, showForm, sourcePage,
    submitted: req.query.submitted === "1", formError: ""
  });
});
router.post("/contact", async (req, res) => {
  const inquiryTypes = {
    donor: "Donor", funder: "Funder", university: "University", business: "Business",
    volunteer: "Volunteer/Mentor", other: "Other"
  };
  const pillarNames = {
    education: "Education", "basic-human-needs": "Basic Human Needs", "job-creation": "Job Creation"
  };
  const supportNames = {
    funding: "Funding", "student-projects": "Student projects", mentoring: "Mentoring",
    expertise: "Expertise", "in-kind": "In-kind"
  };
  const text = (value, maxLength) => typeof value === "string" ? value.trim().slice(0, maxLength) : "";
  const list = value => (Array.isArray(value) ? value : [value])
    .filter(item => typeof item === "string").map(item => item.trim());
  const body = req.body || {};
  const typeKey = text(body.inquiry_type, 30).toLowerCase();
  const selectedType = Object.hasOwn(inquiryTypes, typeKey) ? typeKey : "";
  const firstName = text(body.first_name, 50);
  const lastName = text(body.last_name, 50);
  const email = text(body.email, 255).toLowerCase();
  const phone = text(body.phone, 30);
  const representingOrganization = body.representing_organization === "on";
  const organization = representingOrganization ? text(body.organization, 150) : "";
  const role = representingOrganization ? text(body.role, 100) : "";
  const country = text(body.country, 100);
  const stateRegion = text(body.state_region, 100);
  const countryState = `${country} / ${stateRegion}`;
  const pillars = [...new Set(list(body.pillars_of_interest))];
  const supportTypes = [...new Set(list(body.support_types))];
  const message = text(body.message, 10000);
  const givingRange = text(body.giving_range, 50);
  const universityProgram = text(body.university_program, 150);
  const consent = body.consent_to_contact === "on";
  const newsletterOptIn = body.newsletter_opt_in === "on";
  const allowedGivingRanges = ["Under 500", "500–999", "1,000–4,999", "5,000–9,999", "10,000 or more", "Prefer not to say"];
  const validEmail = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email);
  const validPillars = pillars.length > 0 && pillars.every(value => Object.hasOwn(pillarNames, value));
  const validSupport = supportTypes.length > 0 && supportTypes.every(value => Object.hasOwn(supportNames, value));
  const needsGivingRange = supportTypes.includes("funding");
  const formError = !selectedType ? "Choose a valid inquiry type."
    : !firstName || !lastName || !message || !country || !stateRegion || !consent
      ? "Please complete all required fields and consent to be contacted."
      : countryState.length > 100 ? "The combined country and region must be 100 characters or fewer."
      : !validEmail ? "Enter a valid email address."
      : representingOrganization && (!organization || !role)
        ? "Please provide both your organization and role."
        : !validPillars || !validSupport
          ? "Choose at least one valid pillar and one type of support."
          : needsGivingRange && !allowedGivingRanges.includes(givingRange)
            ? "Choose a valid giving range when selecting funding."
            : typeKey === "university" && !universityProgram
              ? "Please enter your university and program." : "";
  const sourcePages = ["/", "/get-involved", "/impact", "/our-work", "/university-projects", "/our-businesses", "/about"];
  const sourcePage = sourcePages.includes(text(body.source_page, 255)) ? text(body.source_page, 255) : "/contact";
  const renderError = (status, message) => res.status(status).render("public/contact", {
    title: "Contact", inquiryTypes: Object.keys(inquiryTypes), selectedType, showForm: true,
    sourcePage, submitted: false, formError: message
  });

  if (formError) return renderError(400, formError);
  const db = req.app.locals.db;
  if (!db) return renderError(503, "Inquiry submission is temporarily unavailable. Please try again later.");

  try {
    await db.transaction(async trx => {
      const contactFields = {
        contact_first: firstName, contact_last: lastName, contact_email: email, phone: phone || null,
        organization: organization || null, org_role: role || null,
        country_state: countryState, newsletter_opt_in: newsletterOptIn
      };
      const [contact] = await trx("contacts").insert(contactFields)
        .onConflict("contact_email").merge(contactFields).returning("contact_id");
      const [inquiry] = await trx("inquiries").insert({
        contact_id: contact.contact_id, inquiry_type: inquiryTypes[typeKey],
        giving_range: needsGivingRange ? givingRange : null,
        university_program: typeKey === "university" ? universityProgram : null,
        message, source_page: sourcePage, consent_to_contact: true
      }).returning("inquiry_id");
      const selectedPillarNames = pillars.map(value => pillarNames[value]);
      const savedPillars = await trx("pillars").whereIn("pillar_name", selectedPillarNames).select("pillar_id", "pillar_name");
      if (savedPillars.length !== selectedPillarNames.length) throw new Error("Inquiry pillar lookup is incomplete.");
      await trx("inquiry_pillars").insert(savedPillars.map(pillar => ({ inquiry_id: inquiry.inquiry_id, pillar_id: pillar.pillar_id })));
      await trx("inquiry_support_types").insert(supportTypes.map(value => ({
        inquiry_id: inquiry.inquiry_id, support_type: supportNames[value]
      })));
    });
    return res.redirect(303, "/contact?submitted=1");
  } catch (error) {
    console.error("Inquiry submission failed:", error.code || error.name);
    return renderError(503, "We couldn’t save your inquiry just now. Please try again later.");
  }
});
router.get("/privacy", renderPublic("privacy"));

module.exports = router;
