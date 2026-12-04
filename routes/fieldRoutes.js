const express = require("express");
const router = express.Router();
const fieldMediaStorage = require("./fieldMediaStorage");
const { isValidJpeg, servePhoto } = require("./fieldPhoto");

const validEntryTypes = new Set(["visit", "people served", "business metrics", "story"]);
// Checks that a date string represents a real calendar date.
const validDate = value => {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const parsed = new Date(`${value}T00:00:00Z`);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString().slice(0, 10) === value;
};
// Handles optional number.
const optionalNumber = value => value === "" || value == null ? null : Number(value);
// Handles valid non negative.
const validNonNegative = (value, integer = false) => value !== "" && value != null
  && !(typeof value === "string" && value.trim() === "")
  && Number.isFinite(Number(value)) && Number(value) >= 0 && (!integer || Number.isInteger(Number(value)));
// Checks whether a value uses the expected UUID format.
const isUuid = value => typeof value === "string"
  && /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(value);
// Validates submission.
function validateSubmission(body) {
  if (!body || !isUuid(body.submissionId)) return "A valid submission ID is required.";
  if (!/^\d+$/.test(String(body.project || "")) || Number(body.project) < 1) return "Choose a valid project.";
  if (!validEntryTypes.has(body.entryType)) return "Choose a valid entry type.";
  if (!validDate(body.entryDate)) return "Enter a valid activity date.";
  const today = new Date().toISOString().slice(0, 10);
  if (body.entryDate > today) return "The activity date cannot be after today.";
  const hasLatitude = body.gpsLat != null && body.gpsLat !== "";
  const hasLongitude = body.gpsLong != null && body.gpsLong !== "";
  if (hasLatitude !== hasLongitude) return "A location must include both latitude and longitude.";
  if (hasLatitude) {
    if (!Number.isFinite(Number(body.gpsLat)) || Number(body.gpsLat) < -90 || Number(body.gpsLat) > 90
      || !Number.isFinite(Number(body.gpsLong)) || Number(body.gpsLong) < -180 || Number(body.gpsLong) > 180) {
      return "Enter valid GPS coordinates.";
    }
    if (body.gpsAccuracyM != null && body.gpsAccuracyM !== ""
      && (!Number.isFinite(Number(body.gpsAccuracyM)) || Number(body.gpsAccuracyM) < 0 || Number(body.gpsAccuracyM) > 999999.99)) {
      return "Enter a valid GPS accuracy.";
    }
    if (body.gpsCapturedAt != null && (typeof body.gpsCapturedAt !== "string"
      || body.gpsCapturedAt.length > 40 || Number.isNaN(Date.parse(body.gpsCapturedAt)))) {
      return "Enter a valid GPS capture time.";
    }
  } else if ((body.gpsAccuracyM != null && body.gpsAccuracyM !== "")
    || (body.gpsCapturedAt != null && body.gpsCapturedAt !== "")) {
    return "GPS accuracy and capture time require coordinates.";
  }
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
    if (!String(body.consentName || "").trim()) return body.consentIsMinor === true ? "Enter the minor’s name." : "Enter the consenter’s name.";
    if (!validDate(body.consentDate)) return "Enter a valid consent date.";
    if (body.consentDate > today) return "The consent date cannot be after today.";
    if (body.consentIsMinor !== true && body.consentIsMinor !== false) return "Record whether the person is a minor.";
    if (body.consentIsMinor && !String(body.guardianName || "").trim()) return "Enter the parent or guardian’s name.";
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
  rejected: "Under review",
  changes_requested: "Under review",
  withdrawn: "Consent withdrawn"
};
// Handles project presentation.
const projectPresentation = pillar => ({
  Education: { icon: "book", color: "yellow" },
  "Basic Human Needs": { icon: "water", color: "green" },
  "Job Creation": { icon: "star", color: "light" }
}[pillar] || { icon: "star", color: "blue" });
// Shapes a database project row for the field app.
const presentProject = row => ({
  id: Number(row.project_id),
  name: row.project_name,
  pillar: row.pillar_name,
  icon: projectPresentation(row.pillar_name).icon,
  color: projectPresentation(row.pillar_name).color,
  startDate: row.project_start_date instanceof Date
    ? row.project_start_date.toISOString().slice(0, 10)
    : String(row.project_start_date).slice(0, 10),
  progress: row.self_sustaining_progress,
  description: row.project_public_description || ""
});
// Loads projects.
async function loadProjects(db) {
  if (!db) return [];
  const rows = await db("projects_businesses as p")
    .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
    .select("p.project_id", "p.project_name", "p.project_start_date", "p.self_sustaining_progress", "p.project_public_description", "pil.pillar_name")
    .orderBy("p.project_name");

  return rows.map(presentProject);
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
// Handles GET /account through this router.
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
// Handles GET /projects through this router.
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
// Handles GET /projects/:projectId through this router.
router.get("/projects/:projectId", async (req, res) => {
  const db = req.app.locals.db;
  const projectId = /^\d+$/.test(req.params.projectId) ? Number(req.params.projectId) : 0;
  let project = null;
  let projectDataUnavailable = !db;
  if (db && projectId > 0) {
    try {
      const row = await db("projects_businesses as p")
        .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
        .where("p.project_id", projectId)
        .first("p.project_id", "p.project_name", "p.project_start_date", "p.self_sustaining_progress", "p.project_public_description", "pil.pillar_name");
      // Initialize the detail view's collection before the entry lookup so a
      // failed secondary query still leaves the project page renderable.
      project = row ? { ...presentProject(row), reports: [] } : null;
      if (project) {
        const staffId = req.session?.staff?.id;
        const rows = staffId ? await db("field_entries")
          .where({ project_id: projectId, recorded_by_user_id: staffId })
          .whereNull("deleted_at")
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
// Handles GET /entries through this router.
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
        .whereNull("e.deleted_at")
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
// Handles POST /api/entries through this router.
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
    const hasGpsLocation = body.gpsLat != null && body.gpsLat !== ""
      && body.gpsLong != null && body.gpsLong !== "";
    const result = await db.transaction(async trx => {
      const project = await trx("projects_businesses").where({ project_id: Number(body.project) }).first("project_id");
      if (!project) return { error: "That project is no longer available." };

      const insert = await trx.raw(`
        INSERT INTO field_entries (
          client_submission_id, project_id, recorded_by_user_id, entry_type, entry_date,
          gps_lat, gps_long, gps_accuracy_m, gps_captured_at,
          people_served, employees_count, hours_worked, monthly_revenue, field_note, review_status
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 'pending')
        ON CONFLICT (client_submission_id) WHERE client_submission_id IS NOT NULL DO NOTHING
        RETURNING entry_id
      `, [
        body.submissionId,
        Number(body.project),
        staffId,
        body.entryType,
        body.entryDate,
        hasGpsLocation ? optionalNumber(body.gpsLat) : null,
        hasGpsLocation ? optionalNumber(body.gpsLong) : null,
        hasGpsLocation ? optionalNumber(body.gpsAccuracyM) : null,
        hasGpsLocation ? body.gpsCapturedAt || null : null,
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
          .first("entry_id", "deleted_at");
        if (!existing) return { conflict: true };
        if (existing.deleted_at) return { entryId: existing.entry_id, duplicate: true, deleted: true };
        entryId = existing.entry_id;
        duplicate = true;
      }

      let media = await trx("media_consent").where({ entry_id: entryId, media_num: 1 }).first("media_id");
      const consentNeeded = body.entryType === "story" || body.hasPhoto === true;
      if (!duplicate && consentNeeded) {
        [media] = await trx("media_consent").insert({
          entry_id: entryId,
          media_num: 1,
          file_url: null,
          photo_expected: body.hasPhoto === true,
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
// Handles POST /api/entries/:submissionId/photo through this router.
router.post("/api/entries/:submissionId/photo", express.raw({ type: "image/jpeg", limit: "900kb" }), async (req, res) => {
  const db = req.app.locals.db;
  const staffId = req.session?.staff?.id;
  const submissionId = req.params.submissionId;
  if (!db || !staffId || !isUuid(submissionId)) return res.status(404).json({ error: "This entry is not available." });
  if (!req.is("image/jpeg") || !isValidJpeg(req.body)) {
    return res.status(400).json({ error: "Choose a valid compressed JPG photo." });
  }
  try {
    const result = await db.transaction(async trx => {
      // Use the same entry lock as review and withdrawal.
      const entry = await trx("field_entries").where({
        client_submission_id: submissionId, recorded_by_user_id: staffId
      }).forUpdate().first("entry_id", "review_status");
      if (!entry) return { status: 404, error: "This entry is not available." };
      const media = await trx("media_consent").where({
        entry_id: entry.entry_id, media_num: 1, consent_given: true
      }).whereNull("withdrawn_at").first("media_id", "storage_key", "file_url", "photo_expected");
      if (!media || entry.review_status === "withdrawn") {
        return { status: 404, error: "The entry or its active consent record was not found." };
      }
      if (media.storage_key || media.file_url) return { status: 200, mediaId: media.media_id };
      if (media.photo_expected === false) return { status: 409, error: "This entry did not include a photo." };
      if (entry.review_status !== "pending") return { status: 409, error: "This entry is no longer waiting for upload." };

      const storageKey = fieldMediaStorage.keyFor(media.media_id);
      if (!await fieldMediaStorage.put(storageKey, req.body)) {
        return { status: 409, error: "A different photo was already uploaded for this entry." };
      }
      await trx("media_consent").where({ media_id: media.media_id }).update({
        storage_key: storageKey,
        file_url: `/field-media/${media.media_id}`,
        file_content_type: "image/jpeg",
        file_size_bytes: req.body.length
      });
      return { status: 201, mediaId: media.media_id };
    });
    if (result.error) return res.status(result.status).json({ error: result.error });
    return res.status(result.status).json({ uploaded: true, mediaId: result.mediaId });
  } catch (error) {
    console.error("Field photo storage failed:", error.code || error.name);
    return res.status(503).json({ error: "The photo could not be uploaded. It remains saved on this device and will be retried." });
  }
});
// Handles GET /photos/:mediaId through this router.
router.get("/photos/:mediaId", async (req, res) => {
  const db = req.app.locals.db;
  const staffId = req.session?.staff?.id;
  if (!db || !staffId || !/^\d{1,10}$/.test(req.params.mediaId) || Number(req.params.mediaId) > 2147483647) return res.sendStatus(404);
  try {
    const photo = await db("media_consent as m").join("field_entries as e", "e.entry_id", "m.entry_id")
      .where({ "m.media_id": Number(req.params.mediaId), "e.recorded_by_user_id": staffId, "m.consent_given": true })
      .whereNull("m.withdrawn_at").whereNot("e.review_status", "withdrawn")
      .first("m.storage_key", "m.file_url");
    return await servePhoto(res, photo, { allowExternal: true });
  } catch (error) {
    console.error("Field photo unavailable:", error.code || error.name);
    return res.sendStatus(503);
  }
});
// Handles GET /entries/:entryId through this router.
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
      .whereNull("e.deleted_at")
      .first(
        "e.entry_id", "e.entry_type", "e.entry_date", "e.people_served", "e.employees_count",
        "e.hours_worked", "e.monthly_revenue", "e.field_note", "e.review_status",
        "e.gps_lat", "e.gps_long", "e.gps_accuracy_m", "e.gps_captured_at",
        "p.project_name", "pil.pillar_name"
      );
    if (!entry) return res.sendStatus(404);

    const consent = await db("media_consent")
      .where({ entry_id: entryId })
      .whereNull("withdrawn_at")
      .select("media_id", "file_url", "storage_key", "caption", "consent_given", "consenter_name", "is_minor", "guardian_name", "consent_date")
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
    const missingColumn = error.code === "42703"
      ? /\bcolumn "?([a-z_][a-z0-9_.]*)"? does not exist\b/i.exec(error.message || "")?.[1]
      : undefined;
    console.error("Field entry detail lookup failed:", error.code || error.name, missingColumn || "");
    res.sendStatus(500);
  }
});
// Handles GET /reports through this router.
router.get("/reports", (_req, res) => res.redirect("/field/entries"));
// Handles GET /sync-queue through this router.
router.get("/sync-queue", (_req, res) => res.redirect("/field/entries"));
// Handles GET /new-entry through this router.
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
