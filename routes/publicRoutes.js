const express = require("express");
const { pages, renderPublic, publishedContent, pageLocals: { pillars, inquiryTypes } } = require("./aboutContent");
const fieldMediaStorage = require("./fieldMediaStorage");
const { classifyInquiry } = require("./inquiryTriage");
const { findOrCreateContact, givingRanges } = require("./inquiryContacts");
const projectBriefLabels = require("./universityBriefs");
const { loadOperationalSettings, renderEmailTemplate, appendSignature } = require("./operationalSettings");
const { publicConsentScope, servePhoto } = require("./fieldPhoto");

const router = express.Router();
router.get("/site-photos/:pageKey/:slot/:digest", require("./contentPhotos").photoHandler(publishedContent));

router.get("/field-media/:mediaId", async (req, res) => {
  const db = req.app.locals.db;
  const mediaId = /^\d{1,10}$/.test(req.params.mediaId) ? Number(req.params.mediaId) : 0;
  if (!db || !mediaId || mediaId > 2147483647) return res.sendStatus(404);

  try {
    const media = await db("media_consent as m")
      .join("field_entries as e", "e.entry_id", "m.entry_id")
      .join("projects_businesses as p", "p.project_id", "e.project_id")
      .where({
        "m.media_id": mediaId, "m.consent_given": true, "m.consent_scope": publicConsentScope,
        "e.review_status": "approved", "p.project_is_published": true
      })
      .whereNull("m.withdrawn_at")
      .first("m.storage_key", "m.file_url");
    return await servePhoto(res, media);
  } catch (error) {
    console.error("Approved field photo lookup failed:", error.code || error.name);
    res.sendStatus(503);
  }
});
// Handles GET /project-photo/:photoId through this router.
router.get("/project-photo/:photoId", async (req, res) => {
  const db = req.app.locals.db;
  const photoId = /^\d{1,10}$/.test(req.params.photoId) ? Number(req.params.photoId) : 0;
  if (!db || !photoId) return res.sendStatus(404);
  try {
    const photo = await db("project_photos as pp").join("projects_businesses as p", "p.project_id", "pp.project_id")
      .where({ "pp.photo_id": photoId, "p.project_is_published": true }).whereNotNull("pp.storage_key")
      .first("pp.storage_key");
    return await servePhoto(res, photo);
  } catch (error) {
    console.error("Project photo lookup failed:", error.code || error.name);
    return res.sendStatus(404);
  }
});

const businessProfiles = require("./businessProfiles");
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
router.get("/impact/projects/:id", async (req, res, next) => {
  const projectId = Number(req.params.id);
  const db = req.app.locals.db;
  if (!Number.isInteger(projectId) || projectId < 1 || !db) return res.status(404).render("public/not-found", { title: "Project not found" });
  try {
    const project = await db("projects_businesses as p")
      .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
      .leftJoin("project_hubs as h", "h.hub_id", "p.hub_id")
      .where({ "p.project_id": projectId, "p.project_is_published": true })
      .first("p.project_id", "p.project_name", "p.project_public_description", "p.project_public_status", "p.project_start_date", "pil.pillar_name", db.raw("COALESCE(h.location_name, p.project_location_name) AS location"), db.raw("COALESCE(h.area, p.project_area) AS area"));
    if (!project) return res.status(404).render("public/not-found", { title: "Project not found" });
    const [sites, metricRows, images, chrome, footerContent] = await Promise.all([
      db("project_sites").where({ project_id: projectId, is_published: true }).select("site_id", "site_name", "site_type", "location_name", "public_description", "site_status").orderBy("site_name"),
      db("field_entries").where({ project_id: projectId, review_status: "approved" })
        .sum("people_served as people_served").sum("employees_count as employees_count").count("entry_id as approved_entries").first(),
      db("media_consent as m").join("field_entries as e", "e.entry_id", "m.entry_id")
        .where({ "e.project_id": projectId, "e.review_status": "approved",
          "m.consent_given": true, "m.consent_scope": publicConsentScope }).whereNull("m.withdrawn_at")
        .where(q => q.whereNotNull("m.storage_key").orWhere("m.file_url", "like", "data:image/%"))
        .select(db.raw("'/field-media/' || m.media_id as file_url"), "m.caption")
        .orderBy("e.entry_date", "desc").orderBy("m.media_num").limit(12),
      publishedContent(db, "navigation"),
      publishedContent(db, "home")
    ]);
    const projectPhotos = await db("project_photos").where({ project_id: projectId }).whereNotNull("storage_key")
      .select(db.raw("'/project-photo/' || photo_id as file_url"), "caption").orderBy("uploaded_at", "desc").orderBy("photo_id");
    const metrics = metricRows || {};
    return res.render("public/impact-project", { title: project.project_name, project, sites, metrics, images: [...projectPhotos, ...images], chrome, footerContent, impactPage: true });
  } catch (error) {
    if (["42P01", "42703"].includes(error.code)) return res.status(404).render("public/not-found", { title: "Project not found" });
    return next(error);
  }
});

async function getPublicProjectGalleryImages(db) {
  const [projectPhotos, fieldPhotos] = await Promise.all([
    db("project_photos as pp").join("projects_businesses as p", "p.project_id", "pp.project_id")
      .where("p.project_is_published", true).whereNotNull("pp.storage_key")
      .select(db.raw("'/project-photo/' || pp.photo_id as file_url"), db.raw("'/impact/projects/' || p.project_id as project_url"), "pp.caption", "pp.uploaded_at", "p.project_name")
      .orderBy("pp.uploaded_at", "desc").limit(30),
    db("media_consent as m").join("field_entries as e", "e.entry_id", "m.entry_id")
      .join("projects_businesses as p", "p.project_id", "e.project_id")
      .where({ "p.project_is_published": true, "e.review_status": "approved", "m.consent_given": true, "m.consent_scope": publicConsentScope })
      .whereNull("m.withdrawn_at").where(q => q.whereNotNull("m.storage_key").orWhere("m.file_url", "like", "data:image/%"))
      .select(db.raw("'/field-media/' || m.media_id as file_url"), db.raw("'/impact/projects/' || p.project_id as project_url"), "m.caption", "e.entry_date as uploaded_at", "p.project_name")
      .orderBy("e.entry_date", "desc").orderBy("m.media_num").limit(30)
  ]);
  return [...projectPhotos, ...fieldPhotos]
    .sort((a, b) => new Date(b.uploaded_at || 0) - new Date(a.uploaded_at || 0))
    .slice(0, 40);
}

router.get("/", async (req, res, next) => {
  try {
    const galleryImages = req.app.locals.db ? await getPublicProjectGalleryImages(req.app.locals.db) : [];
    return renderPublic("home", { galleryImages })(req, res, next);
  } catch (error) { return next(error); }
});
router.get("/about", renderPublic("about"));
router.get("/our-work", workPage);
async function workPage(req, res, next) {
  const db = req.app.locals.db;
  let workProjects = [];
  if (db) {
    try {
      const latestPublicPhoto = db("media_consent as m")
        .join("field_entries as e", "e.entry_id", "m.entry_id")
        .whereColumn("e.project_id", "p.project_id")
        .where({ "e.review_status": "approved", "m.consent_given": true, "m.consent_scope": publicConsentScope })
        .whereNull("m.withdrawn_at")
        .where(q => q.whereNotNull("m.storage_key").orWhere("m.file_url", "like", "data:image/%"))
        .select("m.media_id")
        .orderBy("e.entry_date", "desc").orderBy("e.entry_id", "desc").orderBy("m.media_num")
        .limit(1).as("field_photo_id");
      workProjects = await db("projects_businesses as p")
        .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
        .leftJoin("project_hubs as h", "h.hub_id", "p.hub_id")
        .where("p.project_is_published", true)
        .whereRaw("LOWER(BTRIM(p.project_public_status)) = 'in progress'")
        .whereNotNull("p.project_public_description")
        .select("p.project_id", "p.project_name", "p.project_public_description as description", "p.project_public_status as status", "pil.pillar_name",
          db.raw("COALESCE(h.location_name, p.project_location_name) AS location"),
          db.raw("COALESCE(h.area, p.project_area) AS area"), latestPublicPhoto)
        .orderBy("p.project_name");
      workProjects = workProjects.map(project => {
        const projectText = `${project.project_name} ${project.description || ""}`.toLocaleLowerCase();
        const businessSlug = /cafe|caf[eé]|shave ice/.test(projectText) ? "cafe-and-shave-ice"
          : /farm|garden|poultry|coconut oil/.test(projectText) ? "farming-and-gardens"
          : /her project|menstrual|reusable pad/.test(projectText) ? "her-project" : null;
        return { ...project, infoUrl: businessSlug ? `/our-businesses/${businessSlug}` : `/impact/projects/${project.project_id}` };
      });
    } catch (error) {
      if (!["42P01", "42703", "ECONNREFUSED", "ECONNRESET", "ENOTFOUND", "EAI_AGAIN", "ETIMEDOUT", "28P01"].includes(error.code)) return next(error);
      console.error("Public in-progress project list unavailable:", error.code || error.name);
    }
  }
  return renderPublic("work-index", { pillars, workProjects })(req, res, next);
}
router.get("/our-businesses", businessesPage);
async function businessesPage(req, res, next) {
  try {
    const projects = await req.app.locals.db("projects_businesses as p")
      .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
      .where("pil.pillar_name", "Job Creation")
      .andWhere("p.project_is_published", true)
      .select("p.project_id", "p.project_name", "p.project_public_description", "p.project_public_status", "p.project_location_name")
      .orderBy("p.project_name");
    const businesses = projects.map(project => ({
      ...project,
      name: project.project_name,
      slug: project.project_id,
      category: "SR&C pilot business",
      status: project.project_public_status || "In development",
      location: project.project_location_name || "Location not yet published",
      summary: project.project_public_description || "Project details will be added as they are confirmed.",
      jobsCreated: "Not yet reported"
    }));
    return renderPublic("businesses-index", { businesses })(req, res, next);
  } catch (error) { return next(error); }
}
router.get("/our-businesses/:slug", async (req, res, next) => {
  const business = businessProfiles[req.params.slug];
  if (!business) return res.status(404).render("public/not-found", { title: "Business not found" });
  try {
    const db = req.app.locals.db;
    const projects = await db("projects_businesses as p")
      .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
      .where("pil.pillar_name", "Job Creation")
      .andWhere("p.project_is_published", true)
      .select("p.project_id", "p.project_name", "p.project_public_description");
    const matchesBusiness = project => {
      const text = `${project.project_name} ${project.project_public_description || ""}`.toLocaleLowerCase();
      if (req.params.slug === "cafe-and-shave-ice") return /cafe|caf[eÃ©]|shave ice/.test(text);
      if (req.params.slug === "farming-and-gardens") return /farm|garden|poultry|coconut oil/.test(text);
      if (req.params.slug === "her-project") return /her project|menstrual|reusable pad/.test(text);
      return false;
    };
    const projectIds = projects.filter(matchesBusiness).map(project => project.project_id);
    const images = projectIds.length ? await Promise.all([
      db("project_photos").whereIn("project_id", projectIds).whereNotNull("storage_key")
        .select(db.raw("'/project-photo/' || photo_id as file_url"), "caption", "uploaded_at"),
      db("media_consent as m").join("field_entries as e", "e.entry_id", "m.entry_id")
        .whereIn("e.project_id", projectIds).where({ "e.review_status": "approved", "m.consent_given": true, "m.consent_scope": publicConsentScope })
        .whereNull("m.withdrawn_at").where(q => q.whereNotNull("m.storage_key").orWhere("m.file_url", "like", "data:image/%"))
        .select(db.raw("'/field-media/' || m.media_id as file_url"), "m.caption", "e.entry_date as uploaded_at")
    ]).then(groups => groups.flat().sort((a, b) => new Date(b.uploaded_at || 0) - new Date(a.uploaded_at || 0))) : [];
    return renderPublic("business-detail", { title: business.name, business: { ...business, images } })(req, res, next);
  } catch (error) { return next(error); }
});
// Returns public impact projects.
async function getPublicImpactProjects(db) {
  const result = await db.raw(`
    SELECT
      p.project_id,
      p.project_name,
      p.project_public_description AS description,
      COALESCE(h.location_name, p.project_location_name) AS location,
      COALESCE(h.area, p.project_area) AS area,
      p.project_public_status AS status,
      pil.pillar_name,
      COALESCE(h.latitude, p.project_lat) AS latitude,
      COALESCE(h.longitude, p.project_lng) AS longitude,
      recent.entry_date AS last_updated,
      people.people_served,
      employees.employees_count,
      photo.file_url AS image_url
    FROM projects_businesses AS p
    JOIN pillars AS pil ON pil.pillar_id = p.pillar_id
    LEFT JOIN project_hubs AS h ON h.hub_id = p.hub_id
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
      SELECT '/field-media/' || m.media_id AS file_url
      FROM media_consent AS m
      JOIN field_entries AS e ON e.entry_id = m.entry_id
      WHERE e.project_id = p.project_id
        AND e.review_status = 'approved'
        AND m.consent_given = TRUE
        AND m.consent_scope = ?
        AND (m.storage_key IS NOT NULL OR m.file_url LIKE 'data:image/%')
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
  `, [publicConsentScope]);

  return result.rows.map(project => {
    const projectText = `${project.project_name} ${project.description || ""}`.toLocaleLowerCase();
    let project_type = project.pillar_name;
    let business_slug = null;
    if (/cafe|caf[eé]|shave ice/.test(projectText)) business_slug = "cafe-and-shave-ice";
    else if (/farm|garden|poultry|coconut oil/.test(projectText)) business_slug = "farming-and-gardens";
    else if (/her project|menstrual|reusable pad/.test(projectText)) business_slug = "her-project";
    if (project.pillar_name === "Basic Human Needs") {
      project_type = /water|wash|sanitation|filter/.test(projectText) ? "Clean Water" : "Shelter Improvement";
    }
    return {
    ...project,
    project_type,
      business_slug,
    project_id: Number(project.project_id),
    latitude: Number(project.latitude),
    longitude: Number(project.longitude),
    people_served: project.people_served === null ? null : Number(project.people_served),
    employees_count: project.employees_count === null ? null : Number(project.employees_count)
  };
  });
}
// Returns published project sites.
async function getPublishedProjectSites(db) {
  const result = await db("project_sites as s")
    .join("projects_businesses as p", "p.project_id", "s.project_id")
    .where({ "s.is_published": true, "p.project_is_published": true })
    .select("s.site_id", "s.project_id", "s.site_name", "s.site_type", "s.location_name", "s.public_description", "s.latitude", "s.longitude", "s.site_status", "p.project_name")
    .orderBy("s.site_name");
  return result.map(site => ({ ...site, site_id: Number(site.site_id), project_id: Number(site.project_id), latitude: Number(site.latitude), longitude: Number(site.longitude) }));
}

router.get(["/impact-map", "/projects-map"], mapPage);
async function mapPage(req, res, next) {
  let mapProjects = [];
  let mapSites = [];
  let mapDataState = "ready";
  const db = req.app.locals.db;
  let publicMetrics = { projects: 0, reports: 0, peopleServed: 0, hoursWorked: 0, lastUpdated: null, available: false };

  if (!db) {
    mapDataState = "database-unavailable";
  } else {
    try {
      const [projects, sites, metricRow] = await Promise.all([
        getPublicImpactProjects(db),
        getPublishedProjectSites(db),
        db("field_entries as e")
          .join("projects_businesses as p", "p.project_id", "e.project_id")
          .where({ "e.review_status": "approved", "p.project_is_published": true })
          .count("e.entry_id as reports")
          .countDistinct("p.project_id as projects")
          .sum("e.people_served as people_served")
          .sum("e.hours_worked as hours_worked")
          .max("e.entry_date as last_updated")
          .first()
      ]);
      mapProjects = projects;
      mapSites = sites;
      publicMetrics = {
        projects: Number(metricRow?.projects || 0),
        reports: Number(metricRow?.reports || 0),
        peopleServed: Number(metricRow?.people_served || 0),
        hoursWorked: Number(metricRow?.hours_worked || 0),
        lastUpdated: metricRow?.last_updated || null,
        available: true
      };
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

  return renderPublic("impact-map", {
    mapProjects,
    mapSites,
    publicMetrics,
    mapDataState,
    googleMapsApiKey: process.env.GOOGLE_MAPS_API_KEY || "",
    googleMapsMapId: process.env.GOOGLE_MAPS_MAP_ID || "DEMO_MAP_ID"
  })(req, res);
}
router.get("/accountability", accountabilityPage);
async function accountabilityPage(req, res, next) {
  const db = req.app.locals.db;
  let publicMetrics = { projects: 0, reports: 0, peopleServed: 0, hoursWorked: 0, lastUpdated: null, available: false };
  if (db) {
    try {
      const metricRow = await db("field_entries as e")
        .join("projects_businesses as p", "p.project_id", "e.project_id")
        .where({ "e.review_status": "approved", "p.project_is_published": true })
        .count("e.entry_id as reports")
        .countDistinct("p.project_id as projects")
        .sum("e.people_served as people_served")
        .sum("e.hours_worked as hours_worked")
        .max("e.entry_date as last_updated")
        .first();
      publicMetrics = {
        projects: Number(metricRow?.projects || 0),
        reports: Number(metricRow?.reports || 0),
        peopleServed: Number(metricRow?.people_served || 0),
        hoursWorked: Number(metricRow?.hours_worked || 0),
        lastUpdated: metricRow?.last_updated || null,
        available: true
      };
    } catch (error) {
      console.error("Public accountability metrics unavailable:", error.code || error.name);
    }
  }
  return renderPublic("impact", {
    publicMetrics,
    requestSubmitted: req.query.request === "submitted"
  })(req, res, next);
}
router.post("/accountability/document-requests", async (req, res, next) => {
  const db = req.app.locals.db;
  const name = String(req.body.name || "").trim().slice(0, 160);
  const email = String(req.body.email || "").trim().slice(0, 254);
  const organization = String(req.body.organization || "").trim().slice(0, 200);
  const requested = String(req.body.requested || "").trim().slice(0, 160);
  const message = String(req.body.message || "").trim().slice(0, 5000);
  const allowed = ["Annual reports", "Financial summaries", "Audit records", "Charitable registration documents", "Constitution and governing documents", "Governance policies", "Impact reports", "Project information", "Other"];
  if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || !allowed.includes(requested) || !message) {
    return res.status(400).send("Please provide your name, a valid email, a document type, and a message.");
  }
  if (!db) return res.status(503).send("Document requests are temporarily unavailable.");
  try {
    await db("accountability_document_requests").insert({ name, email, organization: organization || null, requested, message });
    return res.redirect(303, "/accountability?request=submitted#impact-request");
  } catch (error) { return next(error); }
});
// Handles GET /impact through this router.
router.get("/impact", (_req, res) => res.redirect(301, "/accountability"));
// Handles GET /get-involved through this router.
router.get("/get-involved", (req, res) => {
  const requestedType = String(req.query.type || "").toLowerCase();
  const selectedType = inquiryTypes.includes(requestedType) ? requestedType : "";
  const requestedBrief = String(req.query.brief || "");
  const openUniversityBriefs = projectBriefs.filter(brief => brief.status === "Open");
  const selectedBrief = selectedType === "university" ? openUniversityBriefs.find(brief => brief.id === requestedBrief) || null : null;
  const showForm = (req.query.step === "form" || Boolean(selectedBrief)) && Boolean(selectedType);
  if (!showForm) return renderPublic("get-involved", { submitted: req.query.submitted === "1" })(req, res);
  return renderPublic("contact", {
    inquiryTypes, selectedType, showForm, sourcePage: "/get-involved", selectedBrief, openUniversityBriefs,
    submitted: req.query.submitted === "1", formError: ""
  })(req, res);
});
const projectBriefs = [
  { id: "SRCA-UNI-01", title: "Offline-First Field Data Sync & Compression Optimization", pillars: ["Job Creation", "Education"], status: "Open", disciplines: "Information Systems, Computer Science", timeline: "1 Semester", problem: "Field teams often work with intermittent connectivity, making timely and reliable data synchronization difficult. SR&C needs a lightweight approach that preserves accurate records while reducing data use.", deliverables: ["Assess current field data and connectivity workflows", "Prototype and document an offline-first sync and compression approach", "Recommend a small pilot with privacy and reliability measures"] },
  { id: "SRCA-UNI-02", title: "Solar-Powered Village Water Filtration Monitoring System", pillars: ["Basic Human Needs"], status: "Open", disciplines: "Civil or Mechanical Engineering, Environmental Science", timeline: "1–2 Semesters", problem: "Community water systems need practical ways to track filter condition and basic performance where grid power and connectivity may be limited.", deliverables: ["Define locally maintainable water quality and filter monitoring indicators", "Design a solar-powered monitoring concept and field test plan", "Provide a maintenance guide and bill of materials"] },
  { id: "SRCA-UNI-03", title: "Micro-Enterprise Supply Chain & Coconut Oil Cost-Accounting Model", pillars: ["Job Creation"], status: "Open", disciplines: "Supply Chain, Accounting, Business Analytics", timeline: "1 Semester", problem: "Small producers need clearer visibility into sourcing, production costs, inventory, and pricing to make sound operating decisions.", deliverables: ["Map a representative coconut oil supply chain with local partner input", "Build a simple cost-accounting and inventory model", "Prepare a user guide and practical recommendations"] },
  { id: "SRCA-UNI-04", title: "Bilingual Solomon Islands Pijin & English Digital Literacy Curriculum", pillars: ["Education"], status: "In Progress", disciplines: "Education, Instructional Design, Linguistics", timeline: "1 Semester", problem: "Learners benefit from accessible digital literacy materials that reflect local language, context, and available devices.", deliverables: ["Review learner needs and relevant digital skills", "Develop a bilingual lesson sequence and accessible learning materials", "Create an educator guide and evaluation approach"] }
];
const universityLandingLocals = {
  pillars: ["Education", "Basic Human Needs", "Job Creation"], projectBriefs
};
// Handles GET /university-projects through this router.
router.get("/university-projects", renderPublic("universities", universityLandingLocals));
// Handles GET /contact through this router.
router.get("/contact", (req, res) => {
  const query = new URLSearchParams(req.query);
  if (!query.has("source_page")) query.set("source_page", "/get-involved");
  res.redirect(301, `/get-involved?${query.toString()}`);
});
const { sendCrmEmail } = require("./crmEmail");
const inquiryAttempts = new Map();
const inquiryWindowMs = 15 * 60 * 1000;
// Handles allow inquiry.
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
// Returns approved triage corrections.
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
// Handles POST /contact through this router.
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
  // Handles text.
  const text = (value, maxLength) => typeof value === "string" ? value.trim().slice(0, maxLength) : "";
  // Handles list.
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
  const universityName = text(body.university_name, 150);
  const universityProgram = text(body.university_program, 150);
  const requestedBriefId = text(body.university_brief_id, 32);
  const openUniversityBriefs = projectBriefs.filter(brief => brief.status === "Open");
  const selectedBrief = typeKey === "university" ? openUniversityBriefs.find(brief => brief.id === requestedBriefId) || null : null;
  const consent = body.consent_to_contact === "on";
  const newsletterOptIn = body.newsletter_opt_in === "on";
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
          : needsGivingRange && !givingRanges.includes(givingRange)
            ? "Choose a valid giving range when selecting funding."
            : typeKey === "university" && (!universityName || !universityProgram)
              ? "Please enter your university and program."
              : typeKey === "university" && requestedBriefId && !selectedBrief ? "Choose an open project brief." : "";
  const sourcePages = ["/", "/get-involved", "/accountability", "/impact-map", "/projects-map", "/our-work", "/university-projects", "/our-businesses", "/about"];
  const sourcePage = sourcePages.includes(text(body.source_page, 255)) ? text(body.source_page, 255) : "/contact";
  // Renders error.
  const renderError = (status, message) => {
    res.status(status);
    return renderPublic("contact", {
      inquiryTypes: Object.keys(inquiryTypes), selectedType, showForm: true, sourcePage, selectedBrief, openUniversityBriefs,
      submitted: false, formError: message
    })(req, res);
  };

  if (body.website_url) return res.redirect(303, "/contact?submitted=1");
  // Handles too many.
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
    // Send validated form selections and the message without contact_details.
    triage = await classifyInquiry({
      message, selectedType: inquiryTypes[typeKey], selectedPillars: pillars.map(value => pillarNames[value]),
      supportTypes: supportTypes.map(value => supportNames[value]), givingRange: needsGivingRange ? givingRange : "",
      owners: ownerCandidates, corrections
    });
  } catch (error) {
    console.error("Gemini inquiry triage unavailable:", error.status || error.code || error.name);
  }
  try {
    const operationalSettings = await loadOperationalSettings(db);
    const configuredOwnerId = operationalSettings.defaultCrmOwnerId || Number(process.env.CRM_DEFAULT_OWNER_ID);
    const suggestedOwner = triage?.ownerId
      ? ownerCandidates.find(candidate => candidate.user_id === triage.ownerId)
      : null;
    const configuredOwner = Number.isInteger(configuredOwnerId) && configuredOwnerId > 0
      ? ownerCandidates.find(candidate => candidate.user_id === configuredOwnerId)
      : null;
    const owner = suggestedOwner || configuredOwner || null;
    const inquiryId = await db.transaction(async trx => {
      const contactFields = {
        contact_first: firstName, contact_last: lastName, contact_email: email, phone: phone || null,
        organization: organization || null, org_role: role || null,
        country_state: countryState, newsletter_opt_in: newsletterOptIn
      };
      const contactId = await findOrCreateContact(trx, contactFields);
      const [inquiry] = await trx("inquiries").insert({
        contact_id: contactId, contact_details: contactFields, inquiry_type: inquiryTypes[typeKey],
        triage_pillar: triage?.pillar || pillarNames[pillars[0]],
        triage_value: triage?.value || "Unsure", triage_spam: triage?.spam ?? false,
        ai_triage_status: triage ? "completed" : "unavailable",
        triage_review_status: "pending",
        giving_range: needsGivingRange ? givingRange : null,
        university_name: typeKey === "university" ? universityName : null,
        university_program: typeKey === "university" ? universityProgram : null,
        university_brief_id: selectedBrief?.id || null,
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
    const templateValues = { inquiry_id: inquiryId, contact_name: `${firstName} ${lastName}` };
    const acknowledgementSubject = renderEmailTemplate(operationalSettings.inquiryAckSubject, templateValues);
    const acknowledgementBody = appendSignature(renderEmailTemplate(operationalSettings.inquiryAckBody, {
      ...templateValues
    }), operationalSettings.crmEmailSignature);
    const [acknowledgement, assignment] = await Promise.allSettled([
      sendCrmEmail(email, acknowledgementSubject, acknowledgementBody),
      sendCrmEmail(owner?.email, renderEmailTemplate(operationalSettings.ownerAssignmentSubject, templateValues),
        appendSignature(renderEmailTemplate(operationalSettings.ownerAssignmentBody, {
          ...templateValues
        }), operationalSettings.crmEmailSignature))
    ]);
    if (acknowledgement.status === "rejected" || assignment.status === "rejected") {
      console.error("Post-submission CRM email task failed");
    }
    if (acknowledgement.status === "fulfilled" && acknowledgement.value) {
      try {
        await db("inquiry_emails").insert({
          inquiry_id: inquiryId, email_direction: "outbound", email_from: process.env.CRM_EMAIL_FROM,
          email_to: email, email_subject: acknowledgementSubject, email_body: acknowledgementBody,
          email_logged_by: null
        });
      } catch (logError) {
        console.error("Public inquiry acknowledgement history could not be saved:", logError.code || logError.name);
      }
    }
    return res.redirect(303, "/get-involved?submitted=1");
  } catch (error) {
    console.error("Inquiry submission failed:", error.code || error.name);
    return renderError(503, "We couldn’t save your inquiry just now. Please try again later.");
  }
});
// Handles GET /privacy through this router.
router.get("/privacy", renderPublic("privacy"));

module.exports = router;
// The editor uses the live page handlers so its preview includes the same
// published projects, metrics, briefs, and map settings as the public page.
module.exports.contentPreviewHandlers = {
  "work-index": workPage,
  "businesses-index": businessesPage,
  "impact-map": mapPage,
  impact: accountabilityPage,
  "business-detail": (req, res) => renderPublic("business-detail", {
    business: (Object.hasOwn(businessProfiles, req.query.profile) && businessProfiles[req.query.profile]) || businessProfiles["cafe-and-shave-ice"]
  })(req, res),
  universities: renderPublic("universities", universityLandingLocals),
  contact: (req, res) => renderPublic("contact", {
    selectedType: inquiryTypes.includes(req.query.type) ? req.query.type : "donor", showForm: true,
    sourcePage: "/get-involved", openUniversityBriefs: projectBriefs.filter(brief => brief.status === "Open"), selectedBrief: null
  })(req, res)
};
