const express = require("express");
const router = express.Router();

// Staff-facing pages are grouped here and mounted at /admin. These are page
// shells only; authentication, roles, and CRM data are intentionally absent.
const pages = [
  ["/", "dashboard", "Admin Dashboard"], ["/login", "login", "Staff Login"],
  ["/mfa", "mfa", "Multi-factor Verification"], ["/crm", "crm-list", "CRM Contacts"],
  ["/crm/:id", "crm-detail", "CRM Contact Details"], ["/field-review", "field-review", "Field Entry Review"],
  ["/content", "content-manager", "Content Manager"], ["/media-consent", "media-consent", "Media Consent"],
  ["/users-roles", "users-roles", "Users and Roles"]
];
// Each route/view pair maps beneath the /admin prefix to one staff workspace page.
pages.forEach(([route, view, title]) => router.get(route, (req, res) => res.render(`admin/${view}`, { title, id: req.params.id || "placeholder" })));

module.exports = router;
