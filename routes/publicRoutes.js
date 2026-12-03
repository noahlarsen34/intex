const express = require("express");
const { pages, renderPublic, pageLocals: { pillars, inquiryTypes } } = require("./aboutContent");
const fieldMediaStorage = require("./fieldMediaStorage");
const { classifyInquiry } = require("./inquiryTriage");

const router = express.Router();

router.get("/field-media/:mediaId", async (req, res) => {
  const db = req.app.locals.db;
  const mediaId = /^\d+$/.test(req.params.mediaId) ? Number(req.params.mediaId) : 0;
  if (!db || !mediaId) return res.sendStatus(404);

  try {
    const media = await db("media_consent as m")
      .join("field_entries as e", "e.entry_id", "m.entry_id")
      .where({
        "m.media_id": mediaId,
        "m.consent_given": true,
        "e.review_status": "approved"
      })
      .whereNull("m.withdrawn_at")
      .first("m.storage_key", "m.file_content_type");
    if (!media?.storage_key) return res.sendStatus(404);

    const stream = await fieldMediaStorage.createReadStream(media.storage_key);
    res.set({ "Content-Type": media.file_content_type || "image/jpeg", "Cache-Control": "no-store" });
    stream.on("error", error => {
      console.error("Approved field photo read failed:", error.code || error.name);
      if (!res.headersSent) res.sendStatus(404);
      else res.destroy(error);
    });
    stream.pipe(res);
  } catch (error) {
    console.error("Approved field photo lookup failed:", error.code || error.name);
    res.sendStatus(503);
  }
});

const businessProfiles = {
  "cafe-and-shave-ice": {
    slug: "cafe-and-shave-ice", name: "Café and shave ice shop", category: "SR&C pilot business",
    heroImage: "/images/business-class.jpg",
    status: "In development", location: "Site under consideration",
    summary: "A women-led café and shave ice shop intended to create local jobs and practical experience in food service and business operations.",
    description: "SR&C’s women’s team is exploring a café and shave ice shop as a pilot business. The concept is being developed to provide meaningful work and hands-on experience that can help employees build skills for future self-employment or business ownership if they choose.",
    progress: ["A location outside the hotels is being explored.", "Rent quotes and a financial forecast are in progress."],
    jobsCreated: "Not yet reported", employees: "Not yet reported", launched: "Not yet launched",
    imageLabel: "Café and shave ice shop images will be added when approved project photos are available."
  },
  "farming-and-gardens": {
    slug: "farming-and-gardens", name: "Farming and gardens", category: "SR&C pilot business",
    heroImage: "/images/home/business.webp",
    status: "In development", location: "Location not yet published",
    summary: "A potential local enterprise producing poultry, pigs, and crops for nearby markets while building practical agricultural and business skills.",
    description: "SR&C is developing a farming and gardens pilot that could produce chickens, pigs, and crops for local markets. The project notes identify strong poultry demand; the business model and implementation plans are still being worked through.",
    progress: ["Potential products include poultry, pigs, and crops.", "Market demand and feasibility are being considered."],
    jobsCreated: "Not yet reported", employees: "Not yet reported", launched: "Not yet launched",
    imageLabel: "Farming and gardens images will be added when approved project photos are available."
  },
  "her-project": {
    slug: "her-project", name: "HER Project collaboration", category: "Potential partner collaboration",
    status: "Exploratory", location: "Makira Province (proposed)",
    summary: "A possible collaboration with World Vision pairing reusable pad production and sales with menstrual health education for girls.",
    description: "SR&C has explored a possible collaboration with World Vision’s HER Project in Makira Province. The concept would combine reusable pad production and sales with menstrual health education for girls. This is a potential partnership and has not been confirmed as an active SR&C business.",
    progress: ["A partnership concept has been discussed.", "The collaboration and implementation details remain unconfirmed."],
    jobsCreated: "Not yet reported", employees: "Not yet reported", launched: "Not confirmed",
    imageLabel: "HER Project collaboration images will be added if the partnership proceeds and approved photos become available."
  }
};
// Shared public templates use this route to mark the current navigation item.
router.use((req, res, next) => {
  res.locals.currentPath = req.path;
  res.locals.navigationDefaults = pages.navigation.defaults;
  res.locals.footerContent = pages.home.defaults;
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
router.get("/impact-map", (_req, res) => res.redirect(301, "/impact#impact-map"));
const businessLandingLocals = { businesses: Object.values(businessProfiles) };
router.get("/our-businesses", renderPublic("businesses-index", businessLandingLocals));
router.get("/our-businesses/:slug", (req, res) => {
  const business = businessProfiles[req.params.slug];
  if (!business) return res.status(404).render("public/not-found", { title: "Business not found" });
  return renderPublic("business-detail", { title: business.name, business })(req, res);
});
async function getPublicImpactProjects(db) {
  const result = await db.raw(`
    SELECT
      p.project_id,
      p.project_name,
      p.project_public_description AS description,
      p.project_location_name AS location,
      p.project_area AS area,
      p.project_public_status AS status,
      pil.pillar_name,
      p.project_lat AS latitude,
      p.project_lng AS longitude,
      recent.entry_date AS last_updated,
      people.people_served,
      employees.employees_count,
      photo.file_url AS image_url
    FROM projects_businesses AS p
    JOIN pillars AS pil ON pil.pillar_id = p.pillar_id
    LEFT JOIN LATERAL (
      SELECT e.entry_date
      FROM field_entries AS e
      WHERE e.project_id = p.project_id
        AND e.review_status = 'approved'
      ORDER BY e.entry_date DESC, e.submitted_at DESC
      LIMIT 1
    ) AS recent ON TRUE
    LEFT JOIN LATERAL (
      SELECT e.people_served
      FROM field_entries AS e
      WHERE e.project_id = p.project_id
        AND e.review_status = 'approved'
        AND e.people_served IS NOT NULL
      ORDER BY e.entry_date DESC, e.submitted_at DESC
      LIMIT 1
    ) AS people ON TRUE
    LEFT JOIN LATERAL (
      SELECT e.employees_count
      FROM field_entries AS e
      WHERE e.project_id = p.project_id
        AND e.review_status = 'approved'
        AND e.employees_count IS NOT NULL
      ORDER BY e.entry_date DESC, e.submitted_at DESC
      LIMIT 1
    ) AS employees ON TRUE
    LEFT JOIN LATERAL (
      SELECT m.file_url
      FROM media_consent AS m
      JOIN field_entries AS e ON e.entry_id = m.entry_id
      WHERE e.project_id = p.project_id
        AND e.review_status = 'approved'
        AND m.consent_given = TRUE
        AND m.file_url IS NOT NULL
        AND m.withdrawn_at IS NULL
      ORDER BY e.entry_date DESC, e.submitted_at DESC, m.media_num
      LIMIT 1
    ) AS photo ON TRUE
    WHERE p.project_is_published = TRUE
      AND NULLIF(BTRIM(p.project_public_description), '') IS NOT NULL
      AND NULLIF(BTRIM(p.project_location_name), '') IS NOT NULL
      AND p.project_lat BETWEEN -13 AND -4
      AND p.project_lng BETWEEN 154 AND 171
    ORDER BY p.project_name
  `);

  return result.rows.map(project => ({
    ...project,
    project_id: Number(project.project_id),
    latitude: Number(project.latitude),
    longitude: Number(project.longitude),
    people_served: project.people_served === null ? null : Number(project.people_served),
    employees_count: project.employees_count === null ? null : Number(project.employees_count)
  }));
}

router.get("/impact", async (req, res, next) => {
  let mapProjects = [];
  let mapDataState = "ready";
  const db = req.app.locals.db;

  if (!db) {
    mapDataState = "database-unavailable";
  } else {
    try {
      mapProjects = await getPublicImpactProjects(db);
      if (!mapProjects.length) mapDataState = "no-published-projects";
    } catch (error) {
      if (["42P01", "42703"].includes(error.code)) {
        mapDataState = "database-migration-needed";
      } else if (["ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "28P01"].includes(error.code)) {
        mapDataState = "database-unavailable";
      } else {
        return next(error);
      }
    }
  }

  return renderPublic("impact", {
    mapProjects,
    mapDataState,
    googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || "",
    googleMapsMapId: process.env.GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID"
  })(req, res);
});
router.get("/accountability", (_req, res) => res.redirect(301, "/impact"));
router.get("/get-involved", renderPublic("get-involved"));
const projectBriefs = [
  { id: "SRCA-UNI-01", title: "Offline-First Field Data Sync & Compression Optimization", pillars: ["Job Creation", "Education"], status: "Open", disciplines: "Information Systems, Computer Science", timeline: "1 Semester", problem: "Field teams often work with intermittent connectivity, making timely and reliable data synchronization difficult. SRCA needs a lightweight approach that preserves accurate records while reducing data use.", deliverables: ["Assess current field data and connectivity workflows", "Prototype and document an offline-first sync and compression approach", "Recommend a small pilot with privacy and reliability measures"] },
  { id: "SRCA-UNI-02", title: "Solar-Powered Village Water Filtration Monitoring System", pillars: ["Basic Human Needs"], status: "Open", disciplines: "Civil or Mechanical Engineering, Environmental Science", timeline: "1–2 Semesters", problem: "Community water systems need practical ways to track filter condition and basic performance where grid power and connectivity may be limited.", deliverables: ["Define locally maintainable water quality and filter monitoring indicators", "Design a solar-powered monitoring concept and field test plan", "Provide a maintenance guide and bill of materials"] },
  { id: "SRCA-UNI-03", title: "Micro-Enterprise Supply Chain & Coconut Oil Cost-Accounting Model", pillars: ["Job Creation"], status: "Open", disciplines: "Supply Chain, Accounting, Business Analytics", timeline: "1 Semester", problem: "Small producers need clearer visibility into sourcing, production costs, inventory, and pricing to make sound operating decisions.", deliverables: ["Map a representative coconut oil supply chain with local partner input", "Build a simple cost-accounting and inventory model", "Prepare a user guide and practical recommendations"] },
  { id: "SRCA-UNI-04", title: "Bilingual Solomon Islands Pijin & English Digital Literacy Curriculum", pillars: ["Education"], status: "In Progress", disciplines: "Education, Instructional Design, Linguistics", timeline: "1 Semester", problem: "Learners benefit from accessible digital literacy materials that reflect local language, context, and available devices.", deliverables: ["Review learner needs and relevant digital skills", "Develop a bilingual lesson sequence and accessible learning materials", "Create an educator guide and evaluation approach"] }
];
const universityLandingLocals = {
  pillars: ["Education", "Basic Human Needs", "Job Creation"], projectBriefs
};
router.get("/university-projects", renderPublic("universities", universityLandingLocals));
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
  return renderPublic("contact", {
    inquiryTypes, selectedType, showForm, sourcePage,
    submitted: req.query.submitted === "1", formError: ""
  })(req, res);
});
const { sendCrmEmail } = require("./crmEmail");
const inquiryAttempts = new Map();
const inquiryWindowMs = 15 * 60 * 1000;

function allowInquiry(key, limit) {
  const now = Date.now();
  if (inquiryAttempts.size >= 5000) {
    for (const [k, entry] of inquiryAttempts) if (entry.expires <= now) inquiryAttempts.delete(k);
    if (inquiryAttempts.size >= 5000 && !inquiryAttempts.has(key)) return false;
  }
  let entry = inquiryAttempts.get(key);
  if (!entry || entry.expires <= now) {
    entry = { expires: now + inquiryWindowMs, count: 0 };
    inquiryAttempts.set(key, entry);
  }
  return ++entry.count <= limit;
}

async function getApprovedTriageCorrections(db) {
  const result = await db.raw(`
    WITH latest AS (
      SELECT DISTINCT ON (t.inquiry_id, t.field_name)
        t.field_name, t.suggested_value, t.final_value
      FROM inquiry_triage_override_logs AS t
      JOIN inquiries AS i ON i.inquiry_id = t.inquiry_id
      WHERE i.ai_triage_status = 'completed'
        AND i.triage_review_status = 'approved'
      ORDER BY t.inquiry_id, t.field_name, t.overridden_at DESC, t.override_id DESC
    )
    SELECT field_name, suggested_value, final_value, COUNT(*)::int AS corrections
    FROM latest
    WHERE suggested_value IS DISTINCT FROM final_value
    GROUP BY field_name, suggested_value, final_value
    HAVING COUNT(*) >= 2
    ORDER BY corrections DESC, field_name
    LIMIT 5
  `);
  return result.rows;
}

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
  const renderError = (status, message) => {
    res.status(status);
    return renderPublic("contact", {
      selectedType, showForm: true, sourcePage, submitted: false, formError: message
    })(req, res);
  };

  if (body.website_url) return res.redirect(303, "/contact?submitted=1");
  const tooMany = () => {
    res.set("Retry-After", String(inquiryWindowMs / 1000));
    return renderError(429, "Too many submissions. Please try again in 15 minutes.");
  };
  if (!allowInquiry("ip:" + req.ip, 30)) return tooMany();
  if (formError) return renderError(400, formError);
  if (!allowInquiry("email:" + email, 3)) return tooMany();
  const db = req.app.locals.db;
  if (!db) return renderError(503, "Inquiry submission is temporarily unavailable. Please try again later.");

  let ownerCandidates = [];
  let triage = null;
  const [ownerResult, correctionResult] = await Promise.allSettled([
    db("users as u").join("roles as r", "r.role_id", "u.role_id")
      .where("u.is_active", true).whereIn("r.role_name", ["Admin", "Editor"])
      .select("u.user_id", "u.first_name", "u.last_name", "u.email", "r.role_name").orderBy("u.first_name"),
    process.env.GEMINI_API_KEY ? getApprovedTriageCorrections(db) : Promise.resolve([])
  ]);
  if (ownerResult.status === "fulfilled") ownerCandidates = ownerResult.value;
  else console.error("Inquiry owner candidates unavailable:", ownerResult.reason?.code || ownerResult.reason?.name || "unknown");
  const corrections = correctionResult.status === "fulfilled" ? correctionResult.value : [];
  if (correctionResult.status === "rejected") {
    console.error("Inquiry triage feedback unavailable:", correctionResult.reason?.code || correctionResult.reason?.name || "unknown");
  }
  try {
    triage = await classifyInquiry({
      message, selectedType: inquiryTypes[typeKey], selectedPillars: pillars.map(value => pillarNames[value]),
      supportTypes: supportTypes.map(value => supportNames[value]), givingRange: needsGivingRange ? givingRange : "",
      universityProgram: typeKey === "university" ? universityProgram : "", owners: ownerCandidates, corrections
    });
  } catch (error) {
    console.error("Gemini inquiry triage unavailable:", error.status || error.code || error.name);
  }
  const defaultOwnerId = Number(process.env.CRM_DEFAULT_OWNER_ID);
  const defaultOwner = Number.isInteger(defaultOwnerId) && defaultOwnerId > 0
    ? ownerCandidates.find(candidate => candidate.user_id === defaultOwnerId) || null : null;
  const owner = triage
    ? ownerCandidates.find(candidate => candidate.user_id === triage.ownerId) || null
    : defaultOwner;

  try {
    const inquiryId = await db.transaction(async trx => {
      const contactFields = {
        contact_first: firstName, contact_last: lastName, contact_email: email, phone: phone || null,
        organization: organization || null, org_role: role || null,
        country_state: countryState, newsletter_opt_in: newsletterOptIn
      };
      let contact = await trx("contacts").whereRaw("lower(contact_email) = ?", [email]).orderBy("contact_id").first("contact_id");
      if (!contact) {
        [contact] = await trx("contacts").insert(contactFields)
          .onConflict("contact_email").ignore().returning("contact_id");
        contact ??= await trx("contacts").where("contact_email", email).first("contact_id");
      }
      const [inquiry] = await trx("inquiries").insert({
        contact_id: contact.contact_id, inquiry_type: inquiryTypes[typeKey],
        triage_pillar: triage?.pillar || pillarNames[pillars[0]],
        triage_value: triage?.value || "Unsure", triage_spam: triage?.spam ?? false,
        ai_triage_status: triage ? "completed" : "unavailable",
        triage_review_status: "pending",
        giving_range: needsGivingRange ? givingRange : null,
        university_program: typeKey === "university" ? universityProgram : null,
        message, source_page: sourcePage, consent_to_contact: true, assigned_owner_id: owner?.user_id ?? null
      }).returning("inquiry_id");
      const selectedPillarNames = pillars.map(value => pillarNames[value]);
      const savedPillars = await trx("pillars").whereIn("pillar_name", selectedPillarNames).select("pillar_id", "pillar_name");
      if (savedPillars.length !== selectedPillarNames.length) throw new Error("Inquiry pillar lookup is incomplete.");
      await trx("inquiry_pillars").insert(savedPillars.map(pillar => ({ inquiry_id: inquiry.inquiry_id, pillar_id: pillar.pillar_id })));
      await trx("inquiry_support_types").insert(supportTypes.map(value => ({
        inquiry_id: inquiry.inquiry_id, support_type: supportNames[value]
      })));
      return inquiry.inquiry_id;
    });
    await Promise.all([
      sendCrmEmail(email, "We received your SRCA inquiry", "Thank you for getting in touch with Solomon Rise & Care Association. Our team will review your inquiry."),
      sendCrmEmail(owner?.email, "New SRCA inquiry", `Inquiry #${inquiryId} was assigned to you. Open the Admin portal and select Relationships to review it.`)
    ]);
    return res.redirect(303, "/contact?submitted=1");
  } catch (error) {
    console.error("Inquiry submission failed:", error.code || error.name);
    return renderError(503, "We couldn’t save your inquiry just now. Please try again later.");
  }
});
router.get("/privacy", renderPublic("privacy"));

module.exports = router;
module.exports.contentPreviewLocals = {
  "businesses-index": businessLandingLocals,
  "business-detail": { business: businessProfiles["cafe-and-shave-ice"] },
  universities: universityLandingLocals
};
