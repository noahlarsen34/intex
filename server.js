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
app.use("/admin", requireWorkspace("/admin"));
app.use("/field", requireWorkspace("/field"));
app.get("/admin", async (req, res) => {
  const staffId = req.session.staff.id;
  const profile = await db("users").join("roles", "users.role_id", "roles.role_id")
    .where({ "users.user_id": staffId, "users.is_active": true })
    .first("users.first_name", "users.last_name", "users.email", "roles.role_name");
  if (!profile) return res.redirect(303, "/login");
  let projects = [], projectListError = null;
  try {
    projects = await db("field_project_assignments as a")
      .join("projects_businesses as p", "p.project_id", "a.project_id")
      .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
      .where({ "a.user_id": staffId })
      .whereNull("a.unassigned_at")
      .select("p.project_id", "p.project_name", "pil.pillar_name")
      .orderBy("p.project_name");
  } catch (error) {
    projectListError = "Project assignments are currently unavailable.";
    console.error("Admin assigned project query failed:", error.code || error.name);
  }
  let dashboardCounts = null, recentSubmissions = [], unassignedNewInquiries = null, dashboardError = null;
  try {
    [dashboardCounts, recentSubmissions] = await Promise.all([
      db("field_entries").select(
        db.raw("COUNT(*)::int AS total"),
        db.raw("COUNT(*) FILTER (WHERE review_status = 'pending')::int AS pending"),
        db.raw("COUNT(*) FILTER (WHERE review_status = 'approved')::int AS approved"),
        db.raw("COUNT(*) FILTER (WHERE review_status IN ('rejected', 'changes_requested', 'withdrawn'))::int AS followup")
      ).first(),
      db("field_entries as e").join("projects_businesses as p", "p.project_id", "e.project_id")
        .select("e.entry_id", "e.entry_type", "e.entry_date", "e.submitted_at", "e.review_status", "p.project_name")
        .orderBy("e.submitted_at", "desc").limit(3)
    ]);
  } catch (error) {
    dashboardError = "Submission data is currently unavailable.";
    console.error("Admin dashboard submission query failed:", error.code || error.name);
  }
  try {
let projects = [], projectListError = null;

try {
  projects = await db("field_project_assignments as a")
    .join("projects_businesses as p", "p.project_id", "a.project_id")
    .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
    .where({ "a.user_id": staffId })
    .whereNull("a.unassigned_at")
    .select("p.project_id", "p.project_name", "pil.pillar_name")
    .orderBy("p.project_name");
} catch (error) {
  projectListError = "Project assignments are currently unavailable.";
  console.error("Admin assigned project query failed:", error.code || error.name);
}

let dashboardCounts = null;
let recentSubmissions = [];
let unassignedNewInquiries = null;
let dashboardError = null;

try {
  [dashboardCounts, recentSubmissions] = await Promise.all([
    db("field_entries").select(
      db.raw("COUNT(*)::int AS total"),
      db.raw("COUNT(*) FILTER (WHERE review_status = 'pending')::int AS pending"),
      db.raw("COUNT(*) FILTER (WHERE review_status = 'approved')::int AS approved"),
      db.raw("COUNT(*) FILTER (WHERE review_status = 'rejected')::int AS followup")
    ).first(),
    db("field_entries as e")
      .join("projects_businesses as p", "p.project_id", "e.project_id")
      .select("e.entry_id", "e.entry_type", "e.entry_date", "e.review_status", "p.project_name")
      .orderBy("e.submitted_at", "desc")
      .limit(3)
  ]);
} catch (error) {
  dashboardError = "Submission data is currently unavailable.";
  console.error("Admin dashboard submission query failed:", error.code || error.name);
}

try {
  const inquiryCount = await db("inquiries")
    .where({ inquiry_status: "New" })
    .whereNull("assigned_owner_id")
    .count({ count: "inquiry_id" })
    .first();

  unassignedNewInquiries = Number(inquiryCount?.count || 0);
} catch (error) {
  console.error("Admin unassigned inquiry count failed:", error.code || error.name);
}

res.render("admin", {
  profile,
  projects,
  projectListError,
  dashboardCounts,
  recentSubmissions,
  unassignedNewInquiries,
  dashboardError
});
});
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
app.use("/", publicRoutes);
app.use("/admin", adminRoutes);
app.use("/field", fieldRoutes);
app.use((_req, res) => res.status(404).render("public/not-found", { title: "Page not found" }));

if (require.main === module) {
  const server = app.listen(PORT, "0.0.0.0", () => {
    console.log(`Server listening on port ${PORT}`);
  });

  server.on("error", (error) => {
    console.error("Server failed to start:", error);
    process.exit(1);
  });
}

module.exports = app;
