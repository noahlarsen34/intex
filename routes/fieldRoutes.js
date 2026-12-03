const express = require("express");
const router = express.Router();
const fieldMediaStorage = require("./fieldMediaStorage");

const validEntryTypes = new Set(["visit", "people served", "business metrics", "story"]);
const validDate = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
const optionalNumber = value => value === "" || value == null ? null : Number(value);
const validNonNegative = (value, integer = false) => value !== "" && value != null
  && !(typeof value === "string" && value.trim() === "")
  && Number.isFinite(Number(value)) && Number(value) >= 0 && (!integer || Number.isInteger(Number(value)));
const isUuid = value => typeof value === "string"
  && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);

function validateSubmission(body) {
  if (!body || !isUuid(body.submissionId)) return "A valid submission ID is required.";
  if (!/^\d+$/.test(String(body.project || "")) || Number(body.project) < 1) return "Choose a valid project.";
  if (!validEntryTypes.has(body.entryType)) return "Choose a valid entry type.";
  if (!validDate(body.entryDate)) return "Enter a valid activity date.";
  const today = new Date().toISOString().slice(0, 10);
  if (body.entryDate > today) return "The activity date cannot be after today.";
  if (body.hasPhoto != null && typeof body.hasPhoto !== "boolean") return "The photo status is invalid.";
  if (body.entryType === "people served" && !validNonNegative(body.peopleServed, true)) return "Enter the number of people served.";
  if (body.entryType === "business metrics") {
    if (!validNonNegative(body.employeesCount, true)) return "Enter the number of employees.";
    if (!validNonNegative(body.hoursWorked) || Math.abs(Number(body.hoursWorked) * 100 - Math.round(Number(body.hoursWorked) * 100)) > 1e-7) return "Enter valid hours worked.";
    if (!validNonNegative(body.monthlyRevenue) || Math.abs(Number(body.monthlyRevenue) * 100 - Math.round(Number(body.monthlyRevenue) * 100)) > 1e-7) return "Enter valid monthly revenue.";
  }

  const consentNeeded = body.entryType === "story" || body.hasPhoto === true;
  if (consentNeeded) {
    if (typeof body.consentGiven !== "boolean") return "Record whether media consent was given.";
    if (body.hasPhoto === true && body.consentGiven !== true) return "Photo upload requires consent.";
    if (!String(body.consentName || "").trim()) return "Enter the consenter’s name.";
    if (!validDate(body.consentDate)) return "Enter a valid consent date.";
    if (body.consentDate > today) return "The consent date cannot be after today.";
    if (body.consentIsMinor !== true && body.consentIsMinor !== false) return "Record whether the person is a minor.";
    if (body.consentIsMinor && !String(body.guardianName || "").trim()) return "Enter the guardian’s name.";
  }
  if (body.fieldNote != null && (typeof body.fieldNote !== "string" || body.fieldNote.length > 10000)) return "The note is too long.";
  return null;
}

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
const projectPresentation = pillar => ({
  Education: { icon: "✦", color: "yellow" },
  "Basic Human Needs": { icon: "◉", color: "green" },
  "Job Creation": { icon: "↗", color: "light" }
}[pillar] || { icon: "◉", color: "blue" });

async function loadProjects(db) {
  if (!db) return [];
  const rows = await db("projects_businesses as p")
    .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
    .select("p.project_id", "p.project_name", "p.project_start_date", "p.self_sustaining_progress", "p.project_public_description", "pil.pillar_name")
    .orderBy("p.project_name");

  return rows.map(row => ({
    id: row.project_id,
    name: row.project_name,
    pillar: row.pillar_name,
    icon: projectPresentation(row.pillar_name).icon,
    color: projectPresentation(row.pillar_name).color,
    startDate: row.project_start_date instanceof Date
      ? row.project_start_date.toISOString().slice(0, 10)
      : String(row.project_start_date).slice(0, 10),
    progress: row.self_sustaining_progress,
    description: row.project_public_description || ""
  }));
}

// Mobile field pages have their own router and header, separate from public
// and staff workflows; these routes are mounted beneath /field.
router.get("/", async (req, res) => {
  let userName = "Field Worker";
  const staffId = req.session?.staff?.id;
  const db = req.app.locals.db;
  let projects = [];
  let projectDataUnavailable = !db;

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

  if (db) {
    try {
      projects = await loadProjects(db);
    } catch (error) {
      projectDataUnavailable = true;
      console.error("Field project list unavailable:", error.code || error.name);
    }
  }

  res.render("field", { projects, userName, projectDataUnavailable });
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

router.get("/projects", async (req, res) => {
  let projects = [];
  let projectDataUnavailable = !req.app.locals.db;
  try {
    projects = await loadProjects(req.app.locals.db);
  } catch (error) {
    projectDataUnavailable = true;
    console.error("Field project list unavailable:", error.code || error.name);
  }
  res.render("field/projects", { title: "Projects", projects, project: null, projectDataUnavailable });
});
router.get("/projects/:projectId", async (req, res) => {
  const db = req.app.locals.db;
  const projectId = /^\d+$/.test(req.params.projectId) ? Number(req.params.projectId) : 0;
  let project = null;
  let projectDataUnavailable = !db;
  if (db && projectId > 0) {
    try {
      [project] = (await loadProjects(db)).filter(item => item.id === projectId);
      project ||= null;
      if (project) {
        const staffId = req.session?.staff?.id;
        const rows = staffId ? await db("field_entries")
          .where({ project_id: projectId, recorded_by_user_id: staffId })
          .select("entry_id", "entry_type", "entry_date", "review_status")
          .orderBy("entry_date", "desc")
          .orderBy("entry_id", "desc") : [];
        const dateFormatter = new Intl.DateTimeFormat("en-GB", {
          day: "2-digit", month: "short", year: "numeric", timeZone: "UTC"
        });
        project.reports = rows.map(row => {
          const date = row.entry_date instanceof Date
            ? row.entry_date.toISOString().slice(0, 10)
            : String(row.entry_date).slice(0, 10);
          return {
            title: reportTypes[row.entry_type] || "Field entry",
            date,
            label: dateFormatter.format(new Date(`${date}T00:00:00Z`)),
            status: reviewStatuses[row.review_status] || "Submitted"
          };
        });
      }
    } catch (error) {
      projectDataUnavailable = true;
      console.error("Field project details unavailable:", error.code || error.name);
    }
  }
  return res.status(project ? 200 : 404).render("field/projects", {
    title: project?.name ?? "Project not found", project, projects: null,
    projectDataUnavailable
  });
});
router.get("/entries", async (req, res) => {
  const db = req.app.locals.db;
  const staffId = req.session?.staff?.id;
  let entries = [];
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

      const dateFormatter = new Intl.DateTimeFormat("en-GB", {
        day: "2-digit", month: "short", year: "numeric", timeZone: "UTC"
      });

      entries = rows.map(row => {
        const date = row.entry_date instanceof Date
          ? row.entry_date.toISOString().slice(0, 10)
          : String(row.entry_date).slice(0, 10);
        const presentation = projectPresentation(row.pillar_name);
        return {
          id: row.entry_id,
          title: reportTypes[row.entry_type] || "Field entry",
          date,
          label: dateFormatter.format(new Date(`${date}T00:00:00Z`)),
          status: reviewStatuses[row.review_status] || "Submitted",
          project: {
            name: row.project_name,
            pillar: row.pillar_name,
            icon: presentation.icon,
            color: presentation.color
          }
        };
      });
    } catch (error) {
      console.error("Field entry history lookup failed:", error.code || error.name);
      entries = [];
      entryHistoryUnavailable = true;
    }
  } else {
    entries = [];
    entryHistoryUnavailable = true;
  }

  res.render("field/reports", {
    title: "My Entries", entries, entryDataIsPreview: false, entryHistoryUnavailable
  });
});
router.post("/api/entries", async (req, res) => {
  const db = req.app.locals.db;
  const staffId = req.session?.staff?.id;
  if (!db || !staffId) return res.status(503).json({ error: "Field sync is unavailable." });
  if (req.body?.userId != null && String(req.body.userId) !== String(staffId)) {
    return res.status(403).json({ error: "This saved entry belongs to a different staff account. Sign in with the account that created it." });
  }

  const validationError = validateSubmission(req.body);
  if (validationError) return res.status(400).json({ error: validationError });

  try {
    const body = req.body;
    const result = await db.transaction(async trx => {
      const project = await trx("projects_businesses").where({ project_id: Number(body.project) }).first("project_id");
      if (!project) return { error: "That project is no longer available." };

      const insert = await trx.raw(`
        INSERT INTO field_entries (
          client_submission_id, project_id, recorded_by_user_id, entry_type, entry_date,
          people_served, employees_count, hours_worked, monthly_revenue, field_note, review_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
        ON CONFLICT (client_submission_id) WHERE client_submission_id IS NOT NULL DO NOTHING
        RETURNING entry_id
      `, [
        body.submissionId,
        Number(body.project),
        staffId,
        body.entryType,
        body.entryDate,
        body.entryType === "people served" ? optionalNumber(body.peopleServed) : null,
        body.entryType === "business metrics" ? optionalNumber(body.employeesCount) : null,
        body.entryType === "business metrics" ? optionalNumber(body.hoursWorked) : null,
        body.entryType === "business metrics" ? optionalNumber(body.monthlyRevenue) : null,
        String(body.fieldNote || "").trim() || null
      ]);

      let entryId = insert.rows[0]?.entry_id;
      let duplicate = false;
      if (!entryId) {
        const existing = await trx("field_entries")
          .where({ client_submission_id: body.submissionId, recorded_by_user_id: staffId })
          .first("entry_id");
        if (!existing) return { conflict: true };
        entryId = existing.entry_id;
        duplicate = true;
      }

      let media = await trx("media_consent").where({ entry_id: entryId, media_num: 1 }).first("media_id");
      const consentNeeded = body.entryType === "story" || body.hasPhoto === true;
      if (!media && consentNeeded) {
        [media] = await trx("media_consent").insert({
          entry_id: entryId,
          media_num: 1,
          file_url: null,
          consent_given: body.consentGiven,
          consenter_name: String(body.consentName).trim(),
          is_minor: body.consentIsMinor,
          guardian_name: body.guardianName ? String(body.guardianName).trim() : null,
          consent_date: body.consentDate
        }).returning("media_id");
      }

      if (!duplicate) {
        await trx("audit_logs").insert({
          user_id: staffId,
          action_type: "Field entry synced",
          target_table: "field_entries",
          target_record_id: entryId
        });
      }

      return { entryId, mediaId: media?.media_id ?? null, duplicate };
    });

    if (result.error) return res.status(400).json({ error: result.error });
    if (result.conflict) return res.status(409).json({ error: "This submission ID is already in use." });
    return res.status(result.duplicate ? 200 : 201).json(result);
  } catch (error) {
    console.error("Field entry sync failed:", error.code || error.name);
    return res.status(500).json({ error: "This entry could not be synced. It remains saved on this device." });
  }
});
router.post("/api/entries/:submissionId/photo", express.raw({ type: "image/jpeg", limit: "900kb" }), async (req, res) => {
  const db = req.app.locals.db;
  const staffId = req.session?.staff?.id;
  const submissionId = req.params.submissionId;
  if (!db || !staffId || !isUuid(submissionId)) return res.status(404).json({ error: "This entry is not available." });
  if (!Buffer.isBuffer(req.body) || req.body.length < 4 || req.body.length > 850 * 1024
    || req.body[0] !== 0xff || req.body[1] !== 0xd8 || req.body[2] !== 0xff) {
    return res.status(400).json({ error: "Choose a valid compressed JPG photo." });
  }

  let entry;
  try {
    entry = await db("field_entries as e")
      .join("media_consent as m", "m.entry_id", "e.entry_id")
      .where({ "e.client_submission_id": submissionId, "e.recorded_by_user_id": staffId, "m.media_num": 1 })
      .whereNull("m.withdrawn_at")
      .first("e.entry_id", "e.review_status", "m.media_id", "m.storage_key");
  } catch (error) {
    console.error("Field photo sync lookup failed:", error.code || error.name);
    return res.status(500).json({ error: "The photo upload could not be prepared." });
  }
  if (!entry) return res.status(404).json({ error: "The entry or its consent record was not found." });
  if (entry.review_status !== "pending") return res.status(409).json({ error: "This entry is no longer waiting for upload." });

  const storageKey = fieldMediaStorage.keyFor(entry.media_id, entry.storage_key);
  try {
    await fieldMediaStorage.put(storageKey, req.body);
    await db("media_consent").where({ media_id: entry.media_id, entry_id: entry.entry_id }).update({
      storage_key: storageKey,
      file_url: `/field-media/${entry.media_id}`,
      file_content_type: "image/jpeg",
      file_size_bytes: req.body.length
    });
    return res.status(201).json({ uploaded: true, mediaId: entry.media_id });
  } catch (error) {
    console.error("Field photo storage failed:", error.code || error.name);
    return res.status(503).json({ error: "The photo could not be uploaded. It remains saved on this device and will be retried." });
  }
});
router.get("/entries/:entryId", async (req, res) => {
  const db = req.app.locals.db;
  const staffId = req.session?.staff?.id;
  const entryId = /^\d+$/.test(req.params.entryId) ? Number(req.params.entryId) : 0;
  if (!db || !staffId || !entryId) return res.sendStatus(404);

  try {
    const entry = await db("field_entries as e")
      .join("projects_businesses as p", "p.project_id", "e.project_id")
      .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
      .where({ "e.entry_id": entryId, "e.recorded_by_user_id": staffId })
      .first(
        "e.entry_id", "e.entry_type", "e.entry_date", "e.people_served", "e.employees_count",
        "e.hours_worked", "e.monthly_revenue", "e.field_note", "e.review_status",
        "p.project_name", "pil.pillar_name"
      );
    if (!entry) return res.sendStatus(404);

    const consent = await db("media_consent")
      .where({ entry_id: entryId })
      .whereNull("withdrawn_at")
      .select("file_url", "caption", "consent_given", "consenter_name", "is_minor", "guardian_name", "consent_date")
      .orderBy("media_num");
    const date = entry.entry_date instanceof Date
      ? entry.entry_date.toISOString().slice(0, 10)
      : String(entry.entry_date).slice(0, 10);
    const dateLabel = new Intl.DateTimeFormat("en-GB", {
      day: "2-digit", month: "short", year: "numeric", timeZone: "UTC"
    }).format(new Date(`${date}T00:00:00Z`));

    res.render("field/entry-view", {
      title: reportTypes[entry.entry_type] || "Field entry",
      entry: { ...entry, date, dateLabel, title: reportTypes[entry.entry_type] || "Field entry" },
      consent
    });
  } catch (error) {
    console.error("Field entry detail lookup failed:", error.code || error.name);
    res.sendStatus(500);
  }
});
router.get("/reports", (_req, res) => res.redirect("/field/entries"));
router.get("/sync-queue", (_req, res) => res.redirect("/field/entries"));
router.get("/new-entry", async (req, res) => {
  let projects = [];
  let projectDataUnavailable = !req.app.locals.db;
  try {
    projects = await loadProjects(req.app.locals.db);
  } catch (error) {
    projectDataUnavailable = true;
    console.error("Field entry projects unavailable:", error.code || error.name);
  }
  res.render("field/new-entry", {
    title: "Field Entry", projects, projectDataUnavailable,
    staffUserId: req.session?.staff?.id ?? ""
  });
});

module.exports = router;
