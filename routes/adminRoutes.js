const express = require("express");
const multer = require("multer");
const { randomBytes } = require("node:crypto");
const router = express.Router();
const fieldMediaStorage = require("./fieldMediaStorage");
const { servePhoto } = require("./fieldPhoto");
const { isValidJpeg } = require("./fieldPhoto");
const projectPhotoUpload = multer({ storage: multer.memoryStorage(), limits: { files: 6, fileSize: 850 * 1024 } }).array("project_photos", 6);
// Handles project photo upload.
function handleProjectPhotoUpload(req, res, next) {
  projectPhotoUpload(req, res, error => {
    if (error) return res.status(400).send("Photos must be JPEG files, up to 850 KB each, with no more than six per project.");
    // Multer only initializes req.body for multipart requests. Keep edit form
    // submissions resilient to browsers holding an older URL-encoded form.
    req.body ||= {};
    next();
  });
}
// Saves project photos.
async function saveProjectPhotos(db, projectId, files, userId) {
  for (const file of files || []) {
    if (file.mimetype !== "image/jpeg") throw new Error("Project photos must be JPEG images.");
    if (!isValidJpeg(file.buffer)) throw new Error("A project photo is not a valid JPEG or exceeds the 1600 × 1600 pixel limit.");
    const [photo] = await db("project_photos").insert({
      project_id: projectId, uploaded_by_user_id: userId
    }).returning("photo_id");
    const storageKey = fieldMediaStorage.projectKeyFor(Number(photo.photo_id));
    try {
      await fieldMediaStorage.put(storageKey, file.buffer);
      await db("project_photos").where({ photo_id: photo.photo_id }).update({ storage_key: storageKey });
    } catch (error) {
      await db("project_photos").where({ photo_id: photo.photo_id }).delete();
      throw error;
    }
  }
}
// Deletes project photos.
async function deleteProjectPhotos(db, projectId, requestedIds) {
  const ids = [...new Set((Array.isArray(requestedIds) ? requestedIds : requestedIds ? [requestedIds] : [])
    .map(Number).filter(id => Number.isSafeInteger(id) && id > 0))];
  if (!ids.length) return;
  const photos = await db("project_photos").where({ project_id: projectId }).whereIn("photo_id", ids)
    .select("photo_id", "storage_key");
  for (const photo of photos) {
    await db("project_photos").where({ project_id: projectId, photo_id: photo.photo_id }).delete();
    if (photo.storage_key) await fieldMediaStorage.remove(photo.storage_key);
  }
}
// Mounts /content through this router.
router.use("/content", require("./aboutAdmin"));
// Mounts /users-roles through this router.
router.use("/users-roles", require("./staffAccounts"));
// Mounts /inquiries through this router.
router.use("/inquiries", require("./crm"));
// Mounts /settings through this router.
router.use("/settings", require("./adminSettings"));
const projectFundingStatuses = ["Grant-Funded", "Self-Sustaining", "Internal Donations", "External Donations", "Mixed Funding", "Unfunded"];
const projectStatuses = ["Early Planning", "In Progress", "Near Completion", "Completed"];
// Requires admin.
async function requireAdmin(req, res, next) {
  const user = await req.app.locals.db("users as u")
    .join("roles as r", "u.role_id", "r.role_id")
    .where({ "u.user_id": req.session.staff.id, "u.is_active": true, "r.role_name": "Admin" })
    .first("u.user_id");
  if (!user) return res.sendStatus(403);
  next();
}
// Requires project editor.
async function requireProjectEditor(req, res, next) {
  const user = await req.app.locals.db("users as u")
    .join("roles as r", "u.role_id", "r.role_id")
    .where({ "u.user_id": req.session.staff.id, "u.is_active": true })
    .whereIn("r.role_name", ["Admin", "Editor"])
    .first("u.user_id");
  if (!user) return res.sendStatus(403);
  next();
}

async function projectFormOptions(db, selectedHubId = null, selectedWorkerIds = [], selectedOfficeStaffIds = []) {
  return Promise.all([
    db("pillars").select("pillar_id", "pillar_name").orderBy("pillar_name"),
    db("users as u").join("roles as r", "u.role_id", "r.role_id")
      .where(function () {
        this.where({ "u.is_active": true, "r.role_name": "Field Worker" });
        if (selectedWorkerIds.length) this.orWhereIn("u.user_id", selectedWorkerIds);
      })
      .select("u.user_id", "u.first_name", "u.last_name").orderBy(["u.last_name", "u.first_name"]),
    db("users as u").join("roles as r", "u.role_id", "r.role_id")
      .where(function () {
        this.where("u.is_active", true).whereIn("r.role_name", ["Admin", "Editor", "Viewer"]);
        if (selectedOfficeStaffIds.length) this.orWhereIn("u.user_id", selectedOfficeStaffIds);
      })
      .select("u.user_id", "u.first_name", "u.last_name", "r.role_name").orderBy(["u.last_name", "u.first_name"]),
    db("project_hubs").where(function () {
      this.where("is_active", true);
      if (selectedHubId !== null && selectedHubId !== undefined) this.orWhere("hub_id", selectedHubId);
    }).orderBy("hub_name")
  ]);
}

router.get("/hubs", requireProjectEditor, async (req, res) => {
  const db = req.app.locals.db;
  const hubs = await db("project_hubs").select("hub_id", "hub_name", "location_name", "area", "latitude", "longitude", "is_active").orderBy("hub_name");
  req.session.hubFormToken ??= randomBytes(32).toString("base64url");
  res.render("admin/hubs", { hubs, token: req.session.hubFormToken, error: null, saved: req.query.saved === "1", values: {} });
});

router.post("/hubs", requireProjectEditor, async (req, res) => {
  const db = req.app.locals.db;
  // Trims and normalizes.
  const clean = value => typeof value === "string" ? value.trim() : "";
  const values = { hub_name: clean(req.body.hub_name), location_name: clean(req.body.location_name), area: clean(req.body.area), latitude: clean(req.body.latitude), longitude: clean(req.body.longitude) };
  const latitude = Number(values.latitude), longitude = Number(values.longitude);
  const valid = req.session.hubFormToken && req.body.token === req.session.hubFormToken && values.hub_name.length > 0 && values.hub_name.length <= 150 &&
    values.location_name.length > 0 && values.location_name.length <= 180 && values.area.length <= 100 &&
    Number.isFinite(latitude) && latitude >= -13 && latitude <= -4 && Number.isFinite(longitude) && longitude >= 154 && longitude <= 171;
  const hubs = await db("project_hubs").select("hub_id", "hub_name", "location_name", "area", "latitude", "longitude", "is_active").orderBy("hub_name");
  if (!valid) return res.status(400).render("admin/hubs", { hubs, token: req.session.hubFormToken, error: "Enter a hub name, location, and valid Solomon Islands coordinates.", saved: false, values });
  try {
    await db("project_hubs").insert({ ...values, latitude, longitude, area: values.area || null, created_by_user_id: req.session.staff.id });
    return res.redirect(303, "/admin/hubs?saved=1");
  } catch (error) {
    console.error("Hub creation failed:", error.code || error.name, error.constraint || "");
    const duplicateName = error.code === "23505" && (!error.constraint || error.constraint.includes("hub_name"));
    const message = duplicateName
      ? "A hub with that name already exists. Choose a different name."
      : "The hub could not be saved. Check the database migration and try again.";
    return res.status(duplicateName ? 400 : 503).render("admin/hubs", { hubs, token: req.session.hubFormToken, error: message, saved: false, values });
  }
});
// Handles GET /projects/new through this router.
router.get("/projects/new", requireAdmin, async (req, res) => {
  const db = req.app.locals.db;
  const [pillars, workers, officeStaff, hubs] = await projectFormOptions(db);
  req.session.projectFormToken ??= randomBytes(32).toString("base64url");
  res.render("admin/project-create", {
    pillars, workers, officeStaff, hubs, token: req.session.projectFormToken, error: null, values: {},
    editing: false, projectId: null, assignedWorkerIds: [], assignedOfficeStaffIds: [], photos: [], staffRole: req.session.staff.role
  });
});
// Handles POST /projects through this router.
router.post("/projects", requireAdmin, handleProjectPhotoUpload, async (req, res) => {
  const db = req.app.locals.db;
  // Trims and normalizes.
  const clean = value => typeof value === "string" ? value.trim() : "";
  const values = {
    project_name: clean(req.body.project_name),
    pillar_id: Number(req.body.pillar_id),
    hub_id: Number(req.body.hub_id),
    project_start_date: clean(req.body.project_start_date),
    self_sustaining_progress: clean(req.body.self_sustaining_progress),
    project_public_description: clean(req.body.project_public_description),
    project_public_status: clean(req.body.project_public_status),
    field_worker_id: clean(req.body.field_worker_id)
  };
  const rawOfficeIds = req.body.office_staff_ids === undefined ? [] : Array.isArray(req.body.office_staff_ids) ? req.body.office_staff_ids : [req.body.office_staff_ids];
  const assignedOfficeStaffIds = [...new Set(rawOfficeIds.map(Number))];
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(values.project_start_date) && !Number.isNaN(Date.parse(values.project_start_date));
  const publish = req.body.project_is_published === "on";
  const valid = req.session.projectFormToken && req.body.token === req.session.projectFormToken && values.project_name.length > 0 && values.project_name.length <= 150 &&
    Number.isInteger(values.pillar_id) && Number.isInteger(values.hub_id) && validDate && projectFundingStatuses.includes(values.self_sustaining_progress) &&
    values.project_public_description.length > 0 && projectStatuses.includes(values.project_public_status) &&
    (!values.field_worker_id || /^\d+$/.test(values.field_worker_id)) && rawOfficeIds.every(value => /^\d+$/.test(String(value)));
  if (!valid) {
    const [pillars, workers, officeStaff, hubs] = await projectFormOptions(db, null, [], assignedOfficeStaffIds);
    return res.status(400).render("admin/project-create", {
      pillars, workers, officeStaff, hubs, token: req.session.projectFormToken, values,
      editing: false, projectId: null, assignedWorkerIds: [], assignedOfficeStaffIds, photos: [], staffRole: req.session.staff.role,
      error: "Check the required fields and select an active hub."
    });
  }
  try {
    const projectId = await db.transaction(async trx => {
      const pillar = await trx("pillars").where({ pillar_id: values.pillar_id }).first("pillar_id");
      if (!pillar) throw new Error("invalid_pillar");
      const hub = await trx("project_hubs").where({ hub_id: values.hub_id, is_active: true }).first();
      if (!hub) throw new Error("invalid_hub");
      const [project] = await trx("projects_businesses").insert({
        pillar_id: values.pillar_id,
        hub_id: hub.hub_id,
        project_name: values.project_name,
        project_start_date: values.project_start_date,
        self_sustaining_progress: values.self_sustaining_progress,
        project_is_published: publish,
        project_public_description: values.project_public_description,
        project_location_name: hub.location_name,
        project_area: hub.area,
        project_public_status: values.project_public_status,
        project_lat: hub.latitude,
        project_lng: hub.longitude
      }).returning("project_id");
      if (values.field_worker_id) {
        const worker = await trx("users as u").join("roles as r", "u.role_id", "r.role_id")
          .where({ "u.user_id": Number(values.field_worker_id), "u.is_active": true, "r.role_name": "Field Worker" }).first("u.user_id");
        if (!worker) throw new Error("invalid_worker");
        await trx("field_project_assignments").insert({ user_id: worker.user_id, project_id: project.project_id, assigned_by_user_id: req.session.staff.id });
      }
      if (assignedOfficeStaffIds.length) {
        const validOffice = await trx("users as u").join("roles as r", "u.role_id", "r.role_id")
          .whereIn("u.user_id", assignedOfficeStaffIds).where({ "u.is_active": true }).whereIn("r.role_name", ["Admin", "Editor", "Viewer"]).pluck("u.user_id");
        if (new Set(validOffice.map(Number)).size !== assignedOfficeStaffIds.length) throw new Error("invalid_office_staff");
        await trx("project_office_assignments").insert(assignedOfficeStaffIds.map(user_id => ({
          user_id, project_id: project.project_id, assigned_by_user_id: req.session.staff.id
        })));
      }
      return project.project_id;
    });
    try { await saveProjectPhotos(db, projectId, req.files, req.session.staff.id); }
    catch (error) {
      console.error("Project photo upload failed:", error.code || error.message || error.name);
      return res.redirect(303, `/admin/projects/${projectId}/edit?photoError=1`);
    }
    delete req.session.projectFormToken;
    return res.redirect(303, "/admin/projects?created=1");
  } catch (error) {
    console.error("Project creation failed:", error.code || error.name);
    const [pillars, workers, officeStaff, hubs] = await projectFormOptions(db, null, [], assignedOfficeStaffIds);
    return res.status(400).render("admin/project-create", {
      pillars, workers, officeStaff, hubs, token: req.session.projectFormToken, values,
      editing: false, projectId: null, assignedWorkerIds: [], assignedOfficeStaffIds, photos: [], staffRole: req.session.staff.role,
      error: "The project could not be saved. Check that the project name is unique and the project hub migration is current."
    });
  }
});
// Handles GET /projects/:projectId/edit through this router.
router.get("/projects/:projectId/edit", requireProjectEditor, async (req, res) => {
  const db = req.app.locals.db;
  const projectId = Number(req.params.projectId);
  if (!Number.isInteger(projectId) || projectId < 1) return res.sendStatus(404);
  const project = await db("projects_businesses").where({ project_id: projectId }).first(
    "project_id", "project_name", "pillar_id", "hub_id", "project_start_date",
    "self_sustaining_progress", "project_public_description", "project_public_status", "project_is_published"
  );
  if (!project) return res.sendStatus(404);
  const assignments = await db("field_project_assignments").where({ project_id: projectId }).whereNull("unassigned_at").pluck("user_id");
  const officeAssignments = await db("project_office_assignments").where({ project_id: projectId }).whereNull("unassigned_at").pluck("user_id");
  const photos = await db("project_photos").where({ project_id: projectId }).whereNotNull("storage_key")
    .select("photo_id", "caption", "uploaded_at").orderBy("uploaded_at", "desc");
  const [pillars, workers, officeStaff, hubs] = await projectFormOptions(db, project.hub_id, assignments, officeAssignments);
  req.session.projectEditTokens ??= {};
  req.session.projectEditTokens[projectId] ??= randomBytes(32).toString("base64url");
  const projectDate = project.project_start_date instanceof Date
    ? project.project_start_date.toISOString().slice(0, 10)
    : String(project.project_start_date).slice(0, 10);
  const values = {
    ...project,
    project_start_date: projectDate,
    project_public_description: project.project_public_description || "",
    project_public_status: projectStatuses.includes(project.project_public_status) ? project.project_public_status : "",
    project_is_published: project.project_is_published ? "on" : ""
  };
  res.render("admin/project-create", {
    pillars, workers, officeStaff, hubs, values, editing: true, projectId,
    assignedWorkerIds: assignments.map(Number), assignedOfficeStaffIds: officeAssignments.map(Number), photos, staffRole: req.session.staff.role,
    token: req.session.projectEditTokens[projectId],
    error: req.query.photoError === "1" ? "Project details were saved, but the photos could not be stored. Use JPEG files under 850 KB and 1600 × 1600 pixels, then try again." : null
  });
});
// Handles GET /project-photo/:photoId through this router.
router.get("/project-photo/:photoId", requireProjectEditor, async (req, res) => {
  const photoId = Number(req.params.photoId);
  if (!Number.isSafeInteger(photoId) || photoId < 1) return res.sendStatus(404);
  const photo = await req.app.locals.db("project_photos").where({ photo_id: photoId }).whereNotNull("storage_key").first("storage_key");
  return servePhoto(res, photo);
});
// Handles POST /projects/:projectId through this router.
router.post("/projects/:projectId", requireProjectEditor, handleProjectPhotoUpload, async (req, res) => {
  const db = req.app.locals.db;
  const projectId = Number(req.params.projectId);
  if (!Number.isInteger(projectId) || projectId < 1) return res.sendStatus(404);
  // Trims and normalizes.
  const clean = value => typeof value === "string" ? value.trim() : "";
  const values = {
    project_name: clean(req.body.project_name),
    pillar_id: Number(req.body.pillar_id),
    hub_id: Number(req.body.hub_id),
    project_start_date: clean(req.body.project_start_date),
    self_sustaining_progress: clean(req.body.self_sustaining_progress),
    project_public_description: clean(req.body.project_public_description),
    project_public_status: clean(req.body.project_public_status),
    project_is_published: req.body.project_is_published === "on" ? "on" : ""
  };
  const rawWorkerIds = req.body.field_worker_ids === undefined
    ? [] : Array.isArray(req.body.field_worker_ids) ? req.body.field_worker_ids : [req.body.field_worker_ids];
  const validWorkerIds = rawWorkerIds.every(id => /^\d+$/.test(String(id)));
  const assignedWorkerIds = [...new Set(rawWorkerIds.map(Number))];
  const rawOfficeIds = req.body.office_staff_ids === undefined ? [] : Array.isArray(req.body.office_staff_ids) ? req.body.office_staff_ids : [req.body.office_staff_ids];
  const validOfficeValues = rawOfficeIds.every(id => /^\d+$/.test(String(id)));
  const assignedOfficeStaffIds = [...new Set(rawOfficeIds.map(Number))];
  const validDate = /^\d{4}-\d{2}-\d{2}$/.test(values.project_start_date) && !Number.isNaN(Date.parse(values.project_start_date));
  const editToken = req.session.projectEditTokens?.[projectId];
  const valid = editToken && req.body.token === editToken && values.project_name.length > 0 && values.project_name.length <= 150 &&
    Number.isInteger(values.pillar_id) && Number.isInteger(values.hub_id) && validDate &&
    projectFundingStatuses.includes(values.self_sustaining_progress) && projectStatuses.includes(values.project_public_status) &&
    values.project_public_description.length > 0 && values.project_public_status.length > 0 && values.project_public_status.length <= 40 &&
    validWorkerIds && validOfficeValues;
  const renderEditForm = async (status, message) => {
    const exists = await db("projects_businesses").where({ project_id: projectId }).first("project_id", "hub_id");
    if (!exists) return res.sendStatus(404);
    const [pillars, workers, officeStaff, hubs] = await projectFormOptions(db, exists.hub_id, assignedWorkerIds, assignedOfficeStaffIds);
    const photos = await db("project_photos").where({ project_id: projectId }).whereNotNull("storage_key")
      .select("photo_id", "caption", "uploaded_at").orderBy("uploaded_at", "desc");
    return res.status(status).render("admin/project-create", {
      pillars, workers, officeStaff, hubs, values, editing: true, projectId, assignedWorkerIds, assignedOfficeStaffIds, photos,
      staffRole: req.session.staff.role, token: editToken, error: message
    });
  };
  if (!valid) return renderEditForm(400, "Check the required fields and staff selections.");

  try {
    const updated = await db.transaction(async trx => {
      const existing = await trx("projects_businesses").where({ project_id: projectId }).forUpdate().first("project_id", "hub_id");
      if (!existing) return false;
      const pillar = await trx("pillars").where({ pillar_id: values.pillar_id }).first("pillar_id");
      if (!pillar) throw new Error("invalid_pillar");
      const hub = await trx("project_hubs").where({ hub_id: values.hub_id }).first("hub_id", "location_name", "area", "latitude", "longitude", "is_active");
      if (!hub || (!hub.is_active && Number(existing.hub_id) !== Number(hub.hub_id))) throw new Error("invalid_hub");
      const activeAssignments = await trx("field_project_assignments").where({ project_id: projectId }).whereNull("unassigned_at").select("user_id");
      const activeIds = new Set(activeAssignments.map(row => Number(row.user_id)));
      const validWorkers = assignedWorkerIds.length
        ? await trx("users as u").join("roles as r", "u.role_id", "r.role_id")
          .whereIn("u.user_id", assignedWorkerIds).where({ "u.is_active": true, "r.role_name": "Field Worker" }).pluck("u.user_id")
        : [];
      const validWorkerIds = new Set(validWorkers.map(Number));
      if (assignedWorkerIds.some(id => !activeIds.has(id) && !validWorkerIds.has(id))) throw new Error("invalid_worker");
      await trx("projects_businesses").where({ project_id: projectId }).update({
        pillar_id: values.pillar_id,
        hub_id: hub.hub_id,
        project_name: values.project_name,
        project_start_date: values.project_start_date,
        self_sustaining_progress: values.self_sustaining_progress,
        project_public_description: values.project_public_description,
        project_location_name: hub.location_name,
        project_area: hub.area,
        project_public_status: values.project_public_status,
        project_lat: hub.latitude,
        project_lng: hub.longitude,
        project_is_published: values.project_is_published === "on"
      });
      const removedIds = [...activeIds].filter(id => !assignedWorkerIds.includes(id));
      if (removedIds.length) {
        await trx("field_project_assignments").where({ project_id: projectId }).whereNull("unassigned_at")
          .whereIn("user_id", removedIds).update({ unassigned_at: trx.fn.now() });
      }
      const newIds = assignedWorkerIds.filter(id => !activeIds.has(id));
      if (newIds.length) {
        await trx("field_project_assignments").insert(newIds.map(user_id => ({
          user_id, project_id: projectId, assigned_by_user_id: req.session.staff.id
        })));
      }
      const activeOffice = await trx("project_office_assignments").where({ project_id: projectId }).whereNull("unassigned_at").select("user_id");
      const activeOfficeIds = new Set(activeOffice.map(row => Number(row.user_id)));
      const validOffice = assignedOfficeStaffIds.length
        ? await trx("users as u").join("roles as r", "u.role_id", "r.role_id")
          .whereIn("u.user_id", assignedOfficeStaffIds).where({ "u.is_active": true }).whereIn("r.role_name", ["Admin", "Editor", "Viewer"]).pluck("u.user_id")
        : [];
      const validOfficeIds = new Set(validOffice.map(Number));
      if (assignedOfficeStaffIds.some(id => !activeOfficeIds.has(id) && !validOfficeIds.has(id))) throw new Error("invalid_office_staff");
      const removedOfficeIds = [...activeOfficeIds].filter(id => !assignedOfficeStaffIds.includes(id));
      if (removedOfficeIds.length) await trx("project_office_assignments").where({ project_id: projectId }).whereNull("unassigned_at").whereIn("user_id", removedOfficeIds).update({ unassigned_at: trx.fn.now() });
      const newOfficeIds = assignedOfficeStaffIds.filter(id => !activeOfficeIds.has(id));
      if (newOfficeIds.length) await trx("project_office_assignments").insert(newOfficeIds.map(user_id => ({ user_id, project_id: projectId, assigned_by_user_id: req.session.staff.id })));
      return true;
    });
    if (!updated) return res.sendStatus(404);
    await deleteProjectPhotos(db, projectId, req.body.delete_project_photos);
    try { await saveProjectPhotos(db, projectId, req.files, req.session.staff.id); }
    catch (error) {
      console.error("Project photo upload failed:", error.code || error.message || error.name);
      return res.redirect(303, `/admin/projects/${projectId}/edit?photoError=1`);
    }
    delete req.session.projectEditTokens?.[projectId];
    return res.redirect(303, "/admin/projects?updated=1");
  } catch (error) {
    console.error("Project update failed:", error.code || error.name);
    return renderEditForm(400, "The project could not be updated. Check that the name is unique and the hub and staff selections are valid.");
  }
});
// Handles GET /projects/:projectId/sites through this router.
router.get("/projects/:projectId/sites", requireAdmin, async (req, res) => {
  const db = req.app.locals.db;
  const projectId = Number(req.params.projectId);
  if (!Number.isInteger(projectId) || projectId < 1) return res.sendStatus(404);
  const project = await db("projects_businesses").where({ project_id: projectId }).first("project_id", "project_name");
  if (!project) return res.sendStatus(404);
  const [sites, entries] = await Promise.all([
    db("project_sites").where({ project_id: projectId }).orderBy("site_name"),
    db("field_entries").where({ project_id: projectId, review_status: "approved" })
      .whereNotNull("gps_lat").whereNotNull("gps_long").whereNull("site_id")
      .select("entry_id", "entry_date", "entry_type", "gps_lat", "gps_long").orderBy("entry_date", "desc")
  ]);
  req.session.siteFormToken ??= randomBytes(32).toString("base64url");
  res.render("admin/project-sites", {
    project, sites, entries, token: req.session.siteFormToken,
    error: req.query.error === "save" ? "The site could not be saved. Check that the project-site migration has been applied." : null,
    saved: req.query.saved === "1", values: {}
  });
});
// Handles POST /projects/:projectId/sites through this router.
router.post("/projects/:projectId/sites", requireAdmin, async (req, res) => {
  const db = req.app.locals.db;
  const projectId = Number(req.params.projectId);
  // Trims and normalizes.
  const clean = value => typeof value === "string" ? value.trim() : "";
  const values = {
    site_name: clean(req.body.site_name), site_type: clean(req.body.site_type),
    location_name: clean(req.body.location_name), public_description: clean(req.body.public_description),
    latitude: clean(req.body.latitude), longitude: clean(req.body.longitude),
    source_entry_id: clean(req.body.source_entry_id)
  };
  const project = await db("projects_businesses").where({ project_id: projectId }).first("project_id", "project_name");
  if (!project) return res.sendStatus(404);
  const lat = values.latitude === "" ? null : Number(values.latitude);
  const lng = values.longitude === "" ? null : Number(values.longitude);
  const valid = req.session.siteFormToken && req.body.token === req.session.siteFormToken && values.site_name.length > 0 && values.site_name.length <= 150 &&
    values.site_type.length > 0 && values.site_type.length <= 60 && values.location_name.length > 0 && values.location_name.length <= 180 &&
    values.public_description.length > 0 && (values.source_entry_id || (Number.isFinite(lat) && Number.isFinite(lng) && lat >= -13 && lat <= -4 && lng >= 154 && lng <= 171));
  if (!valid) {
    const [sites, entries] = await Promise.all([
      db("project_sites").where({ project_id: projectId }).orderBy("site_name"),
      db("field_entries").where({ project_id: projectId, review_status: "approved" }).whereNotNull("gps_lat").whereNotNull("gps_long").whereNull("site_id")
        .select("entry_id", "entry_date", "entry_type", "gps_lat", "gps_long").orderBy("entry_date", "desc")
    ]);
    return res.status(400).render("admin/project-sites", { project, sites, entries, token: req.session.siteFormToken, values, error: "Enter the site details and valid Solomon Islands coordinates, or select an approved GPS report." });
  }
  try {
    await db.transaction(async trx => {
      let sourceEntryId = null;
      let siteLat = lat, siteLng = lng;
      if (values.source_entry_id) {
        const entry = await trx("field_entries").where({ entry_id: Number(values.source_entry_id), project_id: projectId, review_status: "approved" })
          .whereNotNull("gps_lat").whereNotNull("gps_long").whereNull("site_id")
          .first("entry_id", "gps_lat", "gps_long");
        if (!entry) throw new Error("invalid_source_entry");
        sourceEntryId = entry.entry_id;
        siteLat = Number(entry.gps_lat);
        siteLng = Number(entry.gps_long);
      }
      const [site] = await trx("project_sites").insert({
        project_id: projectId, site_name: values.site_name, site_type: values.site_type,
        location_name: values.location_name, public_description: values.public_description,
        latitude: siteLat, longitude: siteLng, site_status: clean(req.body.site_status) || "In progress",
        is_published: req.body.is_published === "on", source_entry_id: sourceEntryId,
        created_by_user_id: req.session.staff.id
      }).returning("site_id");
      if (sourceEntryId) await trx("field_entries").where({ entry_id: sourceEntryId }).update({ site_id: site.site_id });
    });
    return res.redirect(303, `/admin/projects/${projectId}/sites?saved=1`);
  } catch (error) {
    console.error("Project site creation failed:", error.code || error.name);
    return res.status(400).redirect(`/admin/projects/${projectId}/sites?error=save`);
  }
});
// Loads project totals for the selected report filters.
const reportProjects = async (db, filters) => {
  let q = db("projects_businesses as p").join("pillars as pil", "pil.pillar_id", "p.pillar_id")
    .leftJoin("field_entries as e", function () { this.on("e.project_id", "p.project_id").andOn("e.review_status", db.raw("?", ["approved"])); })
    .select("p.project_id", "p.project_name", "p.project_start_date", "p.self_sustaining_progress", "pil.pillar_name")
    .count("e.entry_id as approved_entries_count").sum("e.employees_count as employees_count").sum("e.hours_worked as hours_worked")
    .sum("e.monthly_revenue as monthly_revenue").sum("e.people_served as people_served").groupBy("p.project_id", "pil.pillar_name");
  if (filters.project) q.where("p.project_id", filters.project);
  if (filters.pillar) q.where("pil.pillar_name", filters.pillar);
  if (filters.start_date) q.where(function () { this.whereNull("e.entry_id").orWhere("e.entry_date", ">=", filters.start_date); });
  if (filters.end_date) q.where(function () { this.whereNull("e.entry_id").orWhere("e.entry_date", "<=", filters.end_date); });
  return q.orderBy("p.project_name");
};
// Validates the report filters supplied in the query string.
const reportFilters = query => ({ project: /^\d+$/.test(String(query.project || "")) ? String(query.project) : "", pillar: ["Education", "Basic Human Needs", "Job Creation"].includes(query.pillar) ? query.pillar : "", start_date: /^\d{4}-\d{2}-\d{2}$/.test(query.start_date || "") ? query.start_date : "", end_date: /^\d{4}-\d{2}-\d{2}$/.test(query.end_date || "") ? query.end_date : "" });
// Handles GET /reports through this router.
router.get("/reports", async (req, res) => {
  const db = req.app.locals.db, filters = reportFilters(req.query);
  let rows = [], entries = [], projects = [], error = "";
  try {
    projects = await db("projects_businesses as p").join("pillars as pil", "pil.pillar_id", "p.pillar_id").select("p.project_id", "p.project_name", "pil.pillar_name").orderBy("p.project_name");
    rows = await reportProjects(db, filters);
    let q = db("field_entries as e").join("projects_businesses as p", "p.project_id", "e.project_id").leftJoin("users as r", "r.user_id", "e.recorded_by_user_id").leftJoin("users as a", "a.user_id", "e.reviewed_by_user_id").where("e.review_status", "approved")
      .select("e.entry_id", "e.entry_date", "p.project_name", "e.entry_type", "e.people_served", "e.employees_count", "e.hours_worked", "e.monthly_revenue", "r.first_name as recorder_first", "r.last_name as recorder_last", "a.first_name as approver_first", "a.last_name as approver_last").orderBy("e.entry_date", "desc").limit(100);
    if (filters.project) q.where("e.project_id", filters.project);
    if (filters.start_date) q.where("e.entry_date", ">=", filters.start_date);
    if (filters.end_date) q.where("e.entry_date", "<=", filters.end_date);
    if (filters.pillar) q.join("pillars as fp", "fp.pillar_id", "p.pillar_id").where("fp.pillar_name", filters.pillar);
    entries = await q;
  } catch (e) { error = "Report data is currently unavailable. Please try again later."; console.error("Report query failed:", e.code || e.name); }
  // Handles sum.
  const sum = key => rows.reduce((n, row) => n + Number(row[key] || 0), 0);
  const totals = { revenue: sum("monthly_revenue"), employees: sum("employees_count"), hours: sum("hours_worked"), people: sum("people_served") };
  res.render("admin/project-reports", { title: "Projects Dashboard", filters, rows, entries, projects, totals, error, userRole: req.session.staff.role, created: req.query.created === "1" });
});
// Handles GET /reports/export through this router.
router.get("/reports/export", async (req, res) => {
  const db = req.app.locals.db, filters = reportFilters(req.query), user = req.session.staff;
  if (user.role !== "Admin") return res.status(403).send("Forbidden");
  try {
    const rows = await reportProjects(db, filters);
    // Handles csv cell.
    const csvCell = value => { const safe = String(value ?? "").replace(/[\r\n]+/g, " "); return `"${safe.replaceAll('"', '""')}"`; };
    const csv = ["Project,Pillar,Launch Date,Approved Entries,Employees,Hours,Monthly Revenue,People Served", ...rows.map(row => [row.project_name,row.pillar_name,row.project_start_date,row.approved_entries_count,row.employees_count,row.hours_worked,row.monthly_revenue,row.people_served].map(csvCell).join(","))].join("\r\n");
    await db("audit_logs").insert({ user_id: user.id, action_type: "CSV export", target_table: "field_entries" });
    return res.type("text/csv").attachment("src-care-approved-project-report.csv").send(csv);
  } catch (e) { console.error("Report export failed:", e.code || e.name); return res.status(503).send("Report export is temporarily unavailable."); }
});
// Handles GET /projects through this router.
router.get("/projects", async (req, res) => {
  const db = req.app.locals.db;
  const pillar = String(req.query.pillar || "");
  const status = String(req.query.status || "");
  let projectRows = [];
  let projectListError = null;
  try {
    projectRows = await db("projects_businesses as p")
      .join("pillars as pil", "pil.pillar_id", "p.pillar_id")
      .leftJoin("project_hubs as h", "h.hub_id", "p.hub_id")
      .leftJoin("field_project_assignments as a", function () {
        this.on("a.project_id", "p.project_id").andOnNull("a.unassigned_at");
      })
      .leftJoin("users as u", "u.user_id", "a.user_id")
      .select("p.project_id", "p.project_name as name", db.raw("COALESCE(h.location_name, p.project_location_name) AS location"), "p.project_public_status as status", "pil.pillar_name as pillar")
      .select(db.raw("COALESCE(array_agg(DISTINCT concat_ws(' ', u.first_name, u.last_name)) FILTER (WHERE u.user_id IS NOT NULL), ARRAY[]::text[]) AS staff"))
      .groupBy("p.project_id", "p.project_name", "p.project_public_status", "p.project_location_name", "h.location_name", "pil.pillar_name")
      .orderBy("p.project_name");
  } catch (error) {
    projectListError = "Project data is currently unavailable.";
    console.error("Project list unavailable:", error.code || error.name);
  }
  const pillars = [...new Set(projectRows.map(project => project.pillar))];
  const statuses = [...new Set(projectRows.map(project => project.status))];
  res.render("admin/projects", {
    title: "Projects", project: null, pillars, statuses, pillar, status,
    staffRole: req.session.staff.role,
    canEditProjects: ["Admin", "Editor"].includes(req.session.staff.role),
    created: req.query.created === "1",
    updated: req.query.updated === "1",
    projectListError,
    projects: projectRows.filter(project =>
      (!pillar || project.pillar === pillar) && (!status || project.status === status))
  });
});
// Handles can review fields.
function canReviewFields(req) {
  return ["Admin", "Editor"].includes(req.session?.staff?.role);
}
// Requires field review write.
function requireFieldReviewWrite(req, res, next) {
  if (!canReviewFields(req) || !req.session.fieldReviewToken ||
      req.get("X-Field-Review-Token") !== req.session.fieldReviewToken) return res.sendStatus(403);
  next();
}
// Handles GET /field-review through this router.
router.get("/field-review", (req, res) => {
  const canReview = canReviewFields(req);
  if (canReview) req.session.fieldReviewToken ??= randomBytes(32).toString("base64url");
  res.render("admin/field-review", {
    title: "Field Entry Review",
    canReview,
    canManageEntries: req.session?.staff?.role === "Admin",
    reviewToken: canReview ? req.session.fieldReviewToken : ""
  });
});
// Returns review queue entries.
async function getReviewQueueEntries(db) {
  const rows = await db("field_entries as e")
    .join("projects_businesses as p", "p.project_id", "e.project_id")
    .leftJoin("users as u", "u.user_id", "e.recorded_by_user_id")
    .whereNull("e.deleted_at")
    .leftJoin("media_consent as mc", function () {
      this.on("mc.entry_id", "e.entry_id").andOn("mc.media_num", db.raw("?", [1]));
    })
    .select("e.entry_id", "e.entry_type", "e.entry_date", "e.people_served", "e.employees_count", "e.hours_worked", "e.monthly_revenue", "e.field_note", "e.review_status", "e.review_note", "e.submitted_at", "p.project_name", "u.first_name", "u.last_name", "mc.consenter_name", "mc.consent_date", "mc.is_minor", "mc.guardian_name", "mc.consent_scope")
    .select(db.raw("(mc.file_url IS NOT NULL OR mc.storage_key IS NOT NULL) AND mc.withdrawn_at IS NULL AND mc.consent_given IS TRUE AND e.review_status <> 'withdrawn' AS has_photo"))
    .select(db.raw(`exists (
      select 1 from media_consent m where m.entry_id = e.entry_id
        and m.withdrawn_at is not null and m.photo_deleted_at is null
        and (m.storage_key is not null or (m.file_url is null and m.photo_expected is not false))
    ) as photo_deletion_pending`))
    .orderBy("e.submitted_at", "desc");
  return rows.map(row => ({
    id: String(row.entry_id),
    type: row.entry_type === "story" ? "Community story" : ({ visit: "Project visit", "people served": "People served", "business metrics": "Business metrics" }[row.entry_type] || row.entry_type),
    label: row.entry_type === "visit" ? "VISIT" : row.entry_type === "people served" ? "PEOPLE" : row.entry_type === "business metrics" ? "METRICS" : "STORY",
    project: row.project_name,
    location: "",
    title: row.field_note?.slice(0, 72) || ({ visit: "Project visit", "people served": "People served update", "business metrics": "Business metrics update", story: "Community story" }[row.entry_type]),
    summary: row.field_note || "No additional notes provided.",
    submittedBy: [row.first_name, row.last_name].filter(Boolean).join(" ") || "Field staff",
    submitted: new Date(row.submitted_at).toLocaleString(),
    submittedAt: row.submitted_at,
    review: "Ready to review",
    status: row.review_status === "approved" ? "approved" : ["changes_requested", "rejected", "withdrawn"].includes(row.review_status) ? "followup" : "pending",
    requestNote: row.review_note || "",
    consent: row.review_status === "withdrawn" ? "Withdrawn" : row.consenter_name ? "Recorded" : row.entry_type === "story" ? "Needs checking" : "",
    hasPhoto: row.has_photo === true,
    photoDeletionPending: row.photo_deletion_pending === true,
    detailTitle: row.entry_type === "story" ? "Story" : "Entry details",
    detail: row.field_note || "No notes provided.",
    fieldNote: row.field_note || "",
    activityDate: new Date(row.entry_date).toISOString().slice(0, 10),
    peopleServed: row.people_served,
    employeesCount: row.employees_count,
    hoursWorked: row.hours_worked,
    monthlyRevenue: row.monthly_revenue,
    fields: [
      ["Activity date", row.entry_date instanceof Date ? row.entry_date.toISOString().slice(0, 10) : String(row.entry_date).slice(0, 10)],
      ["People served", row.people_served ?? "Not reported"], ["Employees", row.employees_count ?? "Not reported"],
      ["Hours worked", row.hours_worked ?? "Not reported"], ["Monthly revenue", row.monthly_revenue ?? "Not reported"],
      ...(row.consenter_name ? [["Consent given by", row.consenter_name], ["Consent date", row.consent_date instanceof Date ? row.consent_date.toISOString().slice(0, 10) : String(row.consent_date).slice(0, 10)], ["Minor pictured or quoted", row.is_minor ? "Yes" : "No"], ["Guardian", row.guardian_name || "Not applicable"], ["Permission covers", row.consent_scope]] : [])
    ]
  }));
}
// Handles GET /field-review/data through this router.
router.get("/field-review/data", async (req, res) => {
  const db = req.app.locals.db;
  if (!db) return res.status(503).json({ error: "Review records are unavailable because the database is not connected." });
  try {
    res.json({ entries: await getReviewQueueEntries(db) });
  } catch (error) {
    const missingColumn = error.code === "42703"
      ? /\bcolumn "?([a-z_][a-z0-9_.]*)"? does not exist\b/i.exec(error.message || "")?.[1]
      : undefined;
    console.error("Field review list unavailable:", error.code || error.name, missingColumn || "");
    if (missingColumn === "e.deleted_at") {
      return res.status(503).json({ error: "Apply database/sql/add-field-entry-deletion.sql to the database this app uses, then retry." });
    }
    res.status(503).json({
      error: error.code === "42703"
        ? "The review queue needs a database schema update. Check the application log for the missing column."
        : "The review queue could not be loaded. Check the application log for the database error."
    });
  }
});
// Handles GET /field-review/:id/photo through this router.
router.get("/field-review/:id/photo", async (req, res) => {
  const db = req.app.locals.db;
  if (!db || !/^\d+$/.test(req.params.id)) return res.sendStatus(404);
  try {
    const photo = await db("media_consent as m").join("field_entries as e", "e.entry_id", "m.entry_id")
      .where({ "m.entry_id": Number(req.params.id), "m.media_num": 1, "m.consent_given": true })
      .whereNull("m.withdrawn_at").whereNot("e.review_status", "withdrawn")
      .first("m.file_url", "m.storage_key");
    return await servePhoto(res, photo, { allowExternal: true });
  } catch (error) {
    console.error("Field review photo unavailable:", error.code || error.name);
    res.sendStatus(503);
  }
});
// Handles GET /field-review/:id through this router.
router.get("/field-review/:id", async (req, res) => {
  const db = req.app.locals.db;
  if (!db) return res.status(503).json({ error: "Review records are unavailable." });
  if (!/^\d+$/.test(req.params.id)) return res.sendStatus(400);
  try {
    const row = await db("media_consent as m").join("field_entries as e", "e.entry_id", "m.entry_id")
      .where({ "m.entry_id": Number(req.params.id), "m.media_num": 1, "m.consent_given": true })
      .whereNull("m.withdrawn_at").whereNot("e.review_status", "withdrawn")
      .first("m.file_url", "m.storage_key");
    res.set("Cache-Control", "no-store").json({
      photo: row?.file_url || row?.storage_key ? `/admin/field-review/${Number(req.params.id)}/photo` : ""
    });
  } catch (error) {
    console.error("Field review detail unavailable:", error.code || error.name);
    res.status(503).json({ error: "The entry could not be loaded." });
  }
});

router.post(["/field-review/:id/edit", "/field-review/:id/delete"], requireFieldReviewWrite, async (req, res) => {
  if (req.session.staff.role !== "Admin") return res.sendStatus(403);
  const db = req.app.locals.db;
  const entryId = Number(req.params.id);
  if (!/^\d+$/.test(req.params.id) || entryId < 1 || entryId > 2147483647) return res.sendStatus(400);
  if (!db) return res.status(503).json({ error: "Field entry records are unavailable." });

  const deleting = /\/delete\/?$/i.test(req.path);
  const fields = deleting ? { deleted_at: db.fn.now(), review_status: "withdrawn" } : {};
  if (!deleting) {
    const { activityDate, fieldNote } = req.body || {};
    const date = typeof activityDate === "string" ? new Date(activityDate) : new Date(NaN);
    if (!/^\d{4}-\d{2}-\d{2}$/.test(activityDate) || !Number.isFinite(date.getTime()) ||
        date.toISOString().slice(0, 10) !== activityDate || activityDate > new Date().toISOString().slice(0, 10) ||
        typeof fieldNote !== "string" || fieldNote.length > 10000) {
      return res.status(422).json({ error: "Enter a valid activity date and a note of at most 10,000 characters." });
    }
    fields.entry_date = activityDate;
    fields.field_note = fieldNote.trim() || null;
    for (const [input, column, pattern, max] of [
      ["peopleServed", "people_served", /^\d+$/, 2147483647],
      ["employeesCount", "employees_count", /^\d+$/, 2147483647],
      ["hoursWorked", "hours_worked", /^\d+(\.\d{1,2})?$/, 99999999.99],
      ["monthlyRevenue", "monthly_revenue", /^\d+(\.\d{1,2})?$/, 9999999999.99]
    ]) {
      const value = req.body[input];
      if (typeof value !== "string" || (value !== "" && (!pattern.test(value) || Number(value) > max))) {
        return res.status(422).json({ error: "Enter valid non-negative figures, or leave an unreported figure blank." });
      }
      fields[column] = value === "" ? null : value;
    }
  }

  try {
    const saved = await db.transaction(async trx => {
      const query = trx("field_entries").where({ entry_id: entryId }).whereNull("deleted_at");
      const entry = await query.clone().forUpdate().first("review_status");
      if (!entry || (!deleting && entry.review_status === "withdrawn")) return "missing";
      if (deleting && entry.review_status === "withdrawn") {
        const pendingPhoto = await trx("media_consent").where({ entry_id: entryId })
          .whereNotNull("withdrawn_at").whereNull("photo_deleted_at")
          .where(q => q.whereNotNull("storage_key").orWhere(orphan =>
            orphan.whereNull("file_url").whereRaw("photo_expected IS NOT FALSE")))
          .first("media_id");
        if (pendingPhoto) return "photo-pending";
      }
      await query.update(fields);
      await trx("audit_logs").insert({
        user_id: req.session.staff.id,
        action_type: deleting ? "Field entry deleted" : "Field entry edited",
        target_table: "field_entries",
        target_record_id: entryId
      });
      return true;
    });
    if (saved === "missing") return res.status(404).json({ error: "This field entry is no longer available for that action." });
    if (saved === "photo-pending") return res.status(409).json({ error: "Retry the pending photo deletion before deleting this entry." });
    res.json({ ok: true });
  } catch (error) {
    console.error("Field entry update failed:", error.code || error.name);
    res.status(503).json({ error: "The field entry could not be updated." });
  }
});

router.post("/field-review/:id/decision", requireFieldReviewWrite, async (req, res) => {
  const db = req.app.locals.db;
  const user = req.session?.staff;
  if (!db) return res.status(503).json({ error: "Review decisions are unavailable." });
  if (!/^\d+$/.test(req.params.id)) return res.sendStatus(400);
  const action = req.body?.action;
  if (!["approve", "return_to_review"].includes(action)) {
    return res.status(400).json({ error: "Choose a valid review action." });
  }
  try {
    const entryId = Number(req.params.id);
    const result = await db.transaction(async trx => {
      const current = await trx("field_entries").where({ entry_id: entryId }).whereNull("deleted_at").forUpdate().first("review_status", "entry_type");
      if (!current) return { status: 404 };
      if (action === "approve" && !["pending", "changes_requested", "rejected"].includes(current.review_status)) {
        return { status: 409, error: "This entry is no longer waiting for review." };
      }
      if (action === "approve") {
        const consent = await trx("media_consent").where({ entry_id: entryId, media_num: 1 }).whereNull("withdrawn_at")
          .first("consenter_name", "file_url", "storage_key", "photo_expected");
        if ((current.entry_type === "story" || consent?.file_url || consent?.storage_key) && !consent?.consenter_name) {
          return { status: 409, error: "This story or photo cannot be approved until its consent record is complete." };
        }
        if (consent?.photo_expected && !consent.storage_key && !consent.file_url) {
          return { status: 409, error: "Wait for the field worker’s photo to finish syncing before approving this entry." };
        }
      }
      if (action === "return_to_review" && current.review_status !== "approved") return { status: 409, error: "Only an approved entry can be returned to review." };
      const fields = action === "approve" ? { review_status: "approved", reviewed_by_user_id: user.id, reviewed_at: db.fn.now(), review_note: null }
          : { review_status: "pending", reviewed_by_user_id: null, reviewed_at: null, review_note: null };
      await trx("field_entries").where({ entry_id: entryId }).update(fields);
      await trx("audit_logs").insert({ user_id: user.id, action_type: action === "approve" ? "Field entry approved" : "Field entry returned to review", target_table: "field_entries", target_record_id: entryId });
      return { status: 200 };
    });
    if (result.status === 404) return res.sendStatus(404);
    if (result.error) return res.status(result.status).json({ error: result.error });
    res.json({ ok: true });
  } catch (error) {
    console.error("Field review decision failed:", error.code || error.name);
    res.status(503).json({ error: "The review decision could not be saved." });
  }
});
// Handles POST /field-review/:id/withdraw-consent through this router.
router.post("/field-review/:id/withdraw-consent", requireFieldReviewWrite, async (req, res) => {
  const db = req.app.locals.db;
  const user = req.session?.staff;
  if (!db) return res.status(503).json({ error: "Consent records are unavailable." });
  if (!/^\d+$/.test(req.params.id)) return res.sendStatus(400);
  try {
    const entryId = Number(req.params.id);
    const pending = await db.transaction(async trx => {
      const entry = await trx("field_entries").where({ entry_id: entryId }).whereNull("deleted_at").forUpdate().first("entry_id");
      const consent = entry && await trx("media_consent").where({ entry_id: entryId }).first("media_id");
      if (!consent) throw Object.assign(new Error("No consent record was found."), { status: 404 });
      const changed = await trx("media_consent").where({ entry_id: entryId }).whereNull("withdrawn_at")
        .update({ withdrawn_at: trx.fn.now() });
      if (changed) {
        await trx("field_entries").where({ entry_id: entryId }).update({ review_status: "withdrawn", review_note: "Consent withdrawn; removed from public display.", reviewed_by_user_id: user.id, reviewed_at: trx.fn.now() });
        await trx("audit_logs").insert({ user_id: user.id, action_type: "Story/photo consent withdrawn", target_table: "field_entries", target_record_id: entryId });
      }
      return trx("media_consent").where({ entry_id: entryId }).whereNotNull("withdrawn_at")
        .whereNull("photo_deleted_at")
        .where(q => q.whereNotNull("storage_key").orWhere(orphan =>
          orphan.whereNull("file_url").whereRaw("photo_expected IS NOT FALSE")))
        .select("media_id", "storage_key");
    });
    // Commit revocation first. A repeated request retries any unfinished deletion.
    const deleted = await Promise.all(pending.map(async photo => {
      try {
        await fieldMediaStorage.remove(fieldMediaStorage.keyFor(photo.media_id, photo.storage_key));
        await db("media_consent").where({ media_id: photo.media_id }).whereNotNull("withdrawn_at")
          .whereNull("photo_deleted_at").update({ photo_deleted_at: db.fn.now() });
        return true;
      } catch (error) {
        console.error("Withdrawn field photo deletion failed:", { mediaId: photo.media_id, code: error.code || error.name });
        return false;
      }
    }));
    res.json({ ok: true, deletionPending: deleted.includes(false) });
  } catch (error) {
    if (error.status) return res.status(error.status).json({ error: error.message });
    console.error("Consent withdrawal failed:", error.code || error.name);
    res.status(503).json({ error: "Consent could not be withdrawn." });
  }
});
// Handles GET /login through this router.
router.get("/login", (_req, res) => res.redirect("/login"));

module.exports = router;
module.exports.getReviewQueueEntries = getReviewQueueEntries;
