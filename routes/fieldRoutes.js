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
router.get("/new-entry", (req, res) => res.render("field/new-entry", {
  title: "Field Entry", projects
}));

module.exports = router;
