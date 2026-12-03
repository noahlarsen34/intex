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
        const usingAdditionalAccess = res.locals.dualWorkspace;
        account = {
          name: [user.first_name, user.last_name].filter(Boolean).join(" ") || account.name,
          email: user.email || "",
          role: usingAdditionalAccess ? account.role : user.role_name || account.role,
          permissions: usingAdditionalAccess ? account.permissions : user.role_description || account.permissions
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
  const db = req.app.locals.db;
  const staffId = req.session?.staff?.id;
  let entries = null;
  let entryHistoryUnavailable = false;

  if (staffId && db) {
    try {
      const rows = await db("field_entries as e")
        .join("projects_businesses as p", "p.project_id", "e.project_id")
        .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
        .where("e.recorded_by_user_id", staffId)
        .select("e.entry_id", "e.entry_type", "e.entry_date", "e.review_status", "p.project_name", "pil.pillar_name")
        .orderBy("e.entry_date", "desc")
        .orderBy("e.entry_id", "desc");

      const reportTypes = {
        visit: "Project visit",
        "people served": "People served",
        "business metrics": "Business update",
        story: "Community story"
      };
      const reviewStatuses = {
        pending: "Pending review",
        approved: "Approved",
        rejected: "Needs changes"
      };
      const dateFormatter = new Intl.DateTimeFormat("en-GB", {
        day: "2-digit", month: "short", year: "numeric", timeZone: "UTC"
      });

      entries = rows.map(row => {
        const date = row.entry_date instanceof Date
          ? row.entry_date.toISOString().slice(0, 10)
          : String(row.entry_date).slice(0, 10);
        const project = projects.find(item => item.name === row.project_name);
        return {
          id: row.entry_id,
          title: reportTypes[row.entry_type] || "Field entry",
          date,
          label: dateFormatter.format(new Date(`${date}T00:00:00Z`)),
          status: reviewStatuses[row.review_status] || "Submitted",
          project: {
            name: row.project_name,
            pillar: row.pillar_name,
            icon: project?.icon || "◉",
            color: project?.color || "blue"
          }
        };
      });
    } catch (error) {
      console.error("Field entry history lookup failed:", error.code || error.name);
      if (process.env.NODE_ENV === "production") {
        entries = [];
        entryHistoryUnavailable = true;
      }
    }
  }

  const entryDataIsPreview = entries === null ||
    (entries.length === 0 && process.env.NODE_ENV !== "production");
  if (entryDataIsPreview) {
    entries = projects.flatMap(project => project.reports.map(report => ({ project, ...report })))
      .sort((a, b) => b.date.localeCompare(a.date));
  }

  res.render("field/reports", {
    title: "My Entries", entries, entryDataIsPreview, entryHistoryUnavailable
  });
});
router.get("/reports", (_req, res) => res.redirect("/field/entries"));
router.get("/sync-queue", (_req, res) => res.redirect("/field/entries"));
router.get("/new-entry", async (req, res) => {
  let formProjects = projects;
  const db = req.app.locals.db;
  if (db) {
    try {
      formProjects = await db("projects_businesses")
        .select("project_id as id", "project_name as name")
        .orderBy("project_name");
    } catch (error) {
      console.error("Field entry projects unavailable:", error.code || error.name);
    }
  }
  res.render("field/new-entry", { title: "Field Entry", projects: formProjects });
});

router.post("/entries", async (req, res) => {
  const db = req.app.locals.db;
  const staff = req.session?.staff;
  if (!staff?.id || staff.role !== "Field Worker") return res.sendStatus(403);
  if (!db) return res.status(503).json({ error: "Entries cannot be submitted while the database is unavailable." });

  const body = req.body || {};
  const projectId = Number(body.projectId);
  const entryType = String(body.entryType || "");
  const entryDate = String(body.entryDate || "");
  const fieldNote = String(body.fieldNote || "").trim();
  const validTypes = ["visit", "people served", "business metrics", "story"];
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(entryDate) && !Number.isNaN(Date.parse(`${entryDate}T00:00:00Z`));
  if (!Number.isInteger(projectId) || projectId < 1 || !validTypes.includes(entryType) || !validDate || fieldNote.length > 5000) {
    return res.status(400).json({ error: "Choose a project, entry type, and valid activity date. Notes must be under 5,000 characters." });
  }
  const peopleServed = body.peopleServed === "" || body.peopleServed == null ? null : Number(body.peopleServed);
  const employeesCount = body.employeesCount === "" || body.employeesCount == null ? null : Number(body.employeesCount);
  const hoursWorked = body.hoursWorked === "" || body.hoursWorked == null ? null : Number(body.hoursWorked);
  const monthlyRevenue = body.monthlyRevenue === "" || body.monthlyRevenue == null ? null : Number(body.monthlyRevenue);
  if ((entryType === "people served" && (!Number.isInteger(peopleServed) || peopleServed < 0)) ||
      (entryType === "business metrics" && (!Number.isInteger(employeesCount) || employeesCount < 0 || !Number.isFinite(hoursWorked) || hoursWorked < 0 || !Number.isFinite(monthlyRevenue) || monthlyRevenue < 0))) {
    return res.status(400).json({ error: "Enter valid non-negative values for the fields required by this entry type." });
  }
  const photoData = typeof body.photoData === "string" ? body.photoData : "";
  if (photoData && !/^data:image\/jpeg;base64,[A-Za-z0-9+/]+=*$/.test(photoData)) {
    return res.status(400).json({ error: "The photo must be a compressed JPEG." });
  }
  if (photoData && Buffer.byteLength(photoData, "utf8") > 1200000) {
    return res.status(413).json({ error: "The photo is too large to submit. Choose a smaller photo." });
  }
  const consentRequired = entryType === "story" || Boolean(photoData);
  const consentName = String(body.consentName || "").trim();
  const consentDate = String(body.consentDate || "");
  const isMinor = body.isMinor === true;
  const guardianName = String(body.guardianName || "").trim();
  if (consentRequired && (body.consent !== true || !consentName || consentName.length > 100 ||
      !/^\d{4}-\d{2}-\d{2}$/.test(consentDate) || (isMinor && !guardianName))) {
    return res.status(400).json({ error: "Complete the consent details before submitting this story or photo." });
  }

  try {
    const project = await db("projects_businesses").where({ project_id: projectId }).first("project_id");
    if (!project) return res.status(400).json({ error: "That project is not available." });
    const submissionId = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(String(body.submissionId || ""))
      ? String(body.submissionId) : null;

    const result = await db.transaction(async trx => {
      if (submissionId) {
        const existing = await trx("field_entries").where({ client_submission_id: submissionId }).first("entry_id");
        if (existing) return { entryId: existing.entry_id, duplicate: true };
      }
      const [entry] = await trx("field_entries").insert({
        project_id: projectId,
        recorded_by_user_id: staff.id,
        entry_type: entryType,
        entry_date: entryDate,
        people_served: peopleServed,
        employees_count: employeesCount,
        hours_worked: hoursWorked,
        monthly_revenue: monthlyRevenue,
        field_note: fieldNote || null,
        review_status: "pending",
        client_submission_id: submissionId
      }).returning("entry_id");
      const entryId = entry.entry_id ?? entry;
      if (consentRequired) {
        await trx("media_consent").insert({
          entry_id: entryId,
          media_num: 1,
          file_url: photoData || null,
          caption: fieldNote || null,
          consenter_name: consentName,
          is_minor: isMinor,
          guardian_name: isMinor ? guardianName : null,
          consent_date: consentDate,
          consent_scope: "Public story and photo"
        });
      }
      return { entryId, duplicate: false };
    });
    res.status(result.duplicate ? 200 : 201).json({ ok: true, entryId: result.entryId, duplicate: result.duplicate });
  } catch (error) {
    console.error("Field entry submission failed:", error.code || error.name);
    res.status(503).json({ error: "The entry could not be submitted. Keep the draft and try again." });
  }
});

module.exports = router;
