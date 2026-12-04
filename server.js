const express = require("express");
const app = express();
let path = require('path');
require("dotenv").config({
    path: [path.join(__dirname, ".env.local"), path.join(__dirname, ".env")],
    quiet: true
});
const db = require("./db");
// Route modules provide pages outside the direct preview handlers defined below.
const configureStaffAuth = require("./routes/staffAuth");
const configureSession = require("./session");
const publicRoutes = require("./routes/publicRoutes");
const adminRoutes = require("./routes/adminRoutes");
const fieldRoutes = require("./routes/fieldRoutes");

app.use(express.urlencoded({ extended: true }));
app.use(express.json());

// EJS templates share the views directory; browser-facing assets come from public/.
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));

const PORT = Number(process.env.PORT) || 3000;

const isProduction = process.env.NODE_ENV === "production";

// Liveness confirms the process is running; readiness below separately checks
// that this server can reach PostgreSQL.
app.get("/health/live", (_req, res) => {
  res.status(200).json({ status: "healthy" });
});
// Handles GET /health/ready through this router.
app.get("/health/ready", async (req, res) => {
    if (!db) return res.status(503).json({ status: "database not configured" });
    try {
        await db.raw("SELECT 1");

        res.status(200).json({
            status: "ready"
        });
    } catch (error) {
        console.error(
            "Database readiness check failed:",
            error.code || error.name
        );

        res.status(503).json({
            status: "not ready"
        });
    }
});

// Keep authentication state server-side and issue only a signed session ID
// cookie. PostgreSQL storage is shared across app instances and restarts.
const { cookieName: sessionCookieName } = configureSession(app, db);

const requireWorkspace = configureStaffAuth(app, db, sessionCookieName);
// Mounts /admin through this router.
app.use("/admin", requireWorkspace("/admin"));
// Mounts /field through this router.
app.use("/field", requireWorkspace("/field"));
// Handles GET /admin through this router.
app.get("/admin", async (req, res) => {
  const staffId = req.session.staff.id;
  const profile = await db("users").join("roles", "users.role_id", "roles.role_id")
    .where({ "users.user_id": staffId, "users.is_active": true })
    .first("users.first_name", "users.last_name", "users.email", "roles.role_name");
  if (!profile) return res.redirect(303, "/login");
  let projects = [], projectListError = null;
  let fieldCounts = null, recentSubmissions = [], unassignedNewInquiries = null, documentRequests = [];

  try {
    const fieldProjects = await db("field_project_assignments as a")
      .join("projects_businesses as p", "p.project_id", "a.project_id")
      .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
      .where({ "a.user_id": staffId })
      .whereNull("a.unassigned_at")
      .select("p.project_id", "p.project_name", "pil.pillar_name")
      .orderBy("p.project_name");
    const officeProjects = await db("project_office_assignments as a")
      .join("projects_businesses as p", "p.project_id", "a.project_id")
      .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
      .where({ "a.user_id": staffId })
      .whereNull("a.unassigned_at")
      .select("p.project_id", "p.project_name", "pil.pillar_name")
      .orderBy("p.project_name");
    projects = [...new Map([...fieldProjects, ...officeProjects].map(project => [project.project_id, project])).values()]
      .sort((a, b) => a.project_name.localeCompare(b.project_name));
  } catch (error) {
    projectListError = "Project assignments are currently unavailable.";
    console.error("Admin assigned project query failed:", error.code || error.name);
  }
  const [fieldQueue, inquiryReview] = await Promise.allSettled([
    adminRoutes.getReviewQueueEntries(db),
    db("inquiries").where("triage_review_status", "pending").count("inquiry_id as total").first()
  ]);
  if (fieldQueue.status === "fulfilled") {
    const entries = fieldQueue.value;
    // Handles count.
    const count = status => entries.filter(entry => entry.status === status).length;
    fieldCounts = {
      total: entries.length,
      pending: count("pending"),
      approved: count("approved"),
      followup: count("followup")
    };
    recentSubmissions = entries.slice(0, 5);
  } else {
    console.error("Admin field review queue unavailable:", fieldQueue.reason.code || fieldQueue.reason.name);
  }
  const pendingInquiries = inquiryReview.status === "fulfilled" ? Number(inquiryReview.value.total) : null;
  if (inquiryReview.status === "rejected") {
    console.error("Admin inquiry review count unavailable:", inquiryReview.reason.code || inquiryReview.reason.name);
  }

  try {
    documentRequests = await db("accountability_document_requests")
      .select("request_id", "name", "email", "organization", "requested", "message", "submitted_at")
      .where("status", "new").orderBy("submitted_at", "desc").limit(5);
  } catch (error) {
    console.error("Admin document requests query failed:", error.code || error.name);
  }
  try {
    const inquiryCount = await db("inquiries")
      .where({ inquiry_status: "Pending" })
      .whereNull("assigned_owner_id")
      .count({ count: "inquiry_id" })
      .first();
    unassignedNewInquiries = Number(inquiryCount?.count || 0);
  } catch (error) {
    console.error("Admin unassigned inquiry count failed:", error.code || error.name);
  }

  res.render("admin", {
    profile,
    accessDenied: req.query.accessDenied === "field",
    projects,
    projectListError,
    fieldCounts,
    pendingInquiries,
    recentSubmissions,
    unassignedNewInquiries,
    documentRequests
  });
});
// Handles GET /admin/profile through this router.
app.get("/admin/profile", async (req, res) => {
  const profile = await db("users").join("roles", "users.role_id", "roles.role_id")
    .where({ "users.user_id": req.session.staff.id, "users.is_active": true })
    .first("users.first_name", "users.last_name", "users.email", "roles.role_name", "users.created_at", "users.last_login_at");
  if (!profile) return res.redirect(303, "/login");
  res.render("admin/profile", { profile });
});

// Share the configured database client with mounted handlers, then route all
// URLs not consumed by the preview handlers through their feature modules.
app.locals.db = db;
// Mounts / through this router.
app.use("/", publicRoutes);
// Mounts /admin through this router.
app.use("/admin", adminRoutes);
// Mounts /field through this router.
app.use("/field", fieldRoutes);
app.use((_req, res) => res.status(404).render("public/not-found", { title: "Page not found" }));

if (require.main === module) {
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on port ${PORT}`);
    const stopReminders = require("./routes/crmOverdueReminders").startOverdueReminders(db);
    if (stopReminders) server.once("close", stopReminders);
  });

  server.on("error", (error) => {
    console.error("Server failed to start:", error);
    process.exit(1);
  });
}

module.exports = app;
