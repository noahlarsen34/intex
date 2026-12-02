const express = require("express");
const router = express.Router();
const projects = require("./fieldProjectPreview");

// Mobile field pages have their own router and header, separate from public
// and staff workflows; these routes are mounted beneath /field.
router.get("/", async (req, res) => {
  let userName = "Field Worker";
  const staffId = req.session?.staff?.id;
  const db = req.app.locals.db;

  if (staffId && db) {
    try {
      const user = await db("users")
        .where({ user_id: staffId })
        .first("first_name", "last_name");
      if (user) userName = [user.first_name, user.last_name].filter(Boolean).join(" ") || userName;
    } catch (error) {
      console.error("Field user name lookup failed:", error.code || error.name);
    }
  }

  res.render("field", { projects, userName });
});

router.get("/account", async (req, res) => {
  const db = req.app.locals.db;
  const staffId = req.session?.staff?.id;
  let account = {
    name: "Field Worker",
    email: "",
    role: req.session?.staff?.role || "Field Worker",
    permissions: "Field workspace access"
  };

  if (staffId && db) {
    try {
      const user = await db("users")
        .join("roles", "users.role_id", "roles.role_id")
        .where({ "users.user_id": staffId, "users.is_active": true })
        .first("users.first_name", "users.last_name", "users.email", "roles.role_name", "roles.role_description");
      if (user) {
        account = {
          name: [user.first_name, user.last_name].filter(Boolean).join(" ") || account.name,
          email: user.email || "",
          role: user.role_name || account.role,
          permissions: user.role_description || account.permissions
        };
      }
    } catch (error) {
      console.error("Field account lookup failed:", error.code || error.name);
    }
  }

  res.render("field/account", { title: "Account", account });
});

router.get("/projects", (_req, res) => res.render("field/projects", {
  title: "Your projects", projects, project: null
}));
router.get("/projects/:slug", (req, res) => {
  const project = projects.find(({ slug }) => slug === req.params.slug);
  return res.status(project ? 200 : 404).render("field/projects", {
    title: project?.name ?? "Project not found", project, projects: null
  });
});
router.get("/entries", async (req, res) => {
  let entries = null;
  const db = req.app.locals.db;
  if (db) try {
    const rows = await db("field_entries as e").join("projects_businesses as p", "p.project_id", "e.project_id")
      .join("pillars as pil", "pil.pillar_id", "p.pillar_id").where("e.recorded_by_user_id", req.session.staff.id)
      .select("e.entry_id", "e.entry_type", "e.entry_date", "e.field_note", "e.review_status", "e.review_note", "e.submitted_at", "p.project_name", "pil.pillar_name")
      .orderBy("e.submitted_at", "desc");
    entries = rows.map(row => ({
      title: row.field_note?.slice(0, 72) || ({ visit: "Project visit", "people served": "People served update", "business metrics": "Business update", story: "Community story" }[row.entry_type]),
      project: row.project_name, pillar: row.pillar_name, date: row.entry_date instanceof Date ? row.entry_date.toISOString().slice(0, 10) : String(row.entry_date).slice(0, 10),
      submitted: new Date(row.submitted_at).toLocaleDateString(), status: row.review_status, reviewNote: row.review_note || ""
    }));
  } catch (error) { console.error("Field entry history unavailable:", error.code || error.name); entries = []; }
  res.render("field/reports", { title: "My Entries", projects, entries });
});
router.get("/reports", (_req, res) => res.redirect("/field/entries"));
router.get("/sync-queue", (_req, res) => res.redirect("/field/entries"));
router.get("/new-entry", async (req, res) => {
  let projectChoices = [];
  const db = req.app.locals.db;
  if (db) try {
    projectChoices = await db("projects_businesses as p").join("pillars as pil", "pil.pillar_id", "p.pillar_id")
      .select("p.project_id", "p.project_name", "pil.pillar_name").orderBy("p.project_name");
  } catch (error) { console.error("Field project list unavailable:", error.code || error.name); }
  res.render("field/new-entry", { title: "Field Entry", projects, projectChoices });
});

router.post("/entries", async (req, res) => {
  const db = req.app.locals.db;
  if (!db) return res.status(503).json({ error: "Field submissions are unavailable because the database is not connected." });
  if (req.session?.staff?.role !== "Field Worker") return res.sendStatus(403);
  const body = req.body || {};
  const submissionId = String(body.id || "");
  const projectId = Number(body.project);
  const entryType = String(body.entryType || "");
  const entryDate = String(body.entryDate || "");
  const validTypes = ["visit", "people served", "business metrics", "story"];
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(entryDate) && !Number.isNaN(Date.parse(`${entryDate}T00:00:00Z`));
  if (!submissionId || submissionId.length > 100 || !Number.isInteger(projectId) || projectId < 1 || !validTypes.includes(entryType) || !validDate || typeof body.fieldNote !== "string" || body.fieldNote.length > 5000) {
    return res.status(400).json({ error: "Complete the required entry details and try again." });
  }
  if (entryType === "story" && !body.fieldNote.trim()) return res.status(400).json({ error: "Add the story text before submitting." });
  const photo = typeof body.photo === "string" ? body.photo : "";
  if (photo) {
    const match = photo.match(/^data:image\/(jpeg|png);base64,([A-Za-z0-9+/]+=*)$/);
    if (!match || Buffer.from(match[2], "base64").length > 850 * 1024) return res.status(400).json({ error: "Choose a compressed JPG or PNG photo under 850 KB." });
  }
  const consentNeeded = entryType === "story" || Boolean(photo);
  const consentName = String(body.consentName || "").trim();
  const consentDate = String(body.consentDate || "");
  const consentScope = String(body.consentScope || "Public story and photo").trim();
  const isMinor = body.consentIsMinor === true;
  const guardianName = String(body.guardianName || "").trim();
  if (consentNeeded && (!body.consent || !consentName || consentName.length > 100 || !/^\d{4}-\d{2}-\d{2}$/.test(consentDate) || !consentScope || consentScope.length > 120 || (isMinor && (!guardianName || guardianName.length > 100)))) {
    return res.status(400).json({ error: "Consent details are required for stories and photos. Include a guardian’s name when the person is a minor." });
  }
  if ((photo && consentScope === "Public story only") || (entryType === "story" && consentScope === "Public photo only")) {
    return res.status(400).json({ error: "The consent scope must include each story or photo submitted." });
  }
  const optionalNumber = value => value === "" || value == null ? null : Number(value);
  const peopleServed = optionalNumber(body.peopleServed), employeesCount = optionalNumber(body.employeesCount);
  const hoursWorked = optionalNumber(body.hoursWorked), monthlyRevenue = optionalNumber(body.monthlyRevenue);
  if ([peopleServed, employeesCount, hoursWorked, monthlyRevenue].some(value => value !== null && (!Number.isFinite(value) || value < 0)) || (peopleServed !== null && !Number.isInteger(peopleServed)) || (employeesCount !== null && !Number.isInteger(employeesCount))) {
    return res.status(400).json({ error: "Enter valid non-negative values for the reported figures." });
  }
  try {
    const existing = await db("field_entries").where({ client_submission_id: submissionId }).first("entry_id");
    if (existing) return res.status(200).json({ ok: true, entryId: existing.entry_id, duplicate: true });
    const saved = await db.transaction(async trx => {
      const project = await trx("projects_businesses").where({ project_id: projectId }).first("project_id");
      if (!project) throw Object.assign(new Error("Choose a valid project."), { status: 400 });
      const [entry] = await trx("field_entries").insert({
        project_id: projectId, recorded_by_user_id: req.session.staff.id, entry_type: entryType, entry_date: entryDate,
        people_served: peopleServed, employees_count: employeesCount, hours_worked: hoursWorked, monthly_revenue: monthlyRevenue,
        field_note: body.fieldNote.trim() || null, review_status: "pending", client_submission_id: submissionId
      }).returning(["entry_id"]);
      if (consentNeeded) await trx("media_consent").insert({
        entry_id: entry.entry_id, media_num: 1, file_url: photo || null,
        caption: entryType === "story" ? body.fieldNote.trim().slice(0, 500) : null,
        consenter_name: consentName, is_minor: isMinor, guardian_name: isMinor ? guardianName : null,
        consent_date: consentDate, consent_scope: consentScope
      });
      await trx("audit_logs").insert({ user_id: req.session.staff.id, action_type: "Field entry submitted", target_table: "field_entries", target_record_id: entry.entry_id });
      return entry;
    });
    res.status(201).json({ ok: true, entryId: saved.entry_id });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    if (error.code === "23505") {
      try {
        const existing = await db("field_entries").where({ client_submission_id: submissionId }).first("entry_id");
        if (existing) return res.status(200).json({ ok: true, entryId: existing.entry_id, duplicate: true });
      } catch {}
    }
    console.error("Field entry submission failed:", error.code || error.name);
    res.status(503).json({ error: "The entry could not be submitted. Keep this draft and try again when connected." });
  }
});

module.exports = router;
