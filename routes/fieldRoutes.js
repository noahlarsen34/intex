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
router.get("/entries", (_req, res) => res.render("field/reports", {
  title: "My Entries", projects
}));
router.get("/reports", (_req, res) => res.redirect("/field/entries"));
router.get("/sync-queue", (_req, res) => res.redirect("/field/entries"));
router.get("/new-entry", (req, res) => res.render("field/new-entry", {
  title: "Field Entry", projects
}));

module.exports = router;
