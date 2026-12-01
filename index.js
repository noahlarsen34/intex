const express = require("express");
const path = require("path");
require("dotenv").config({ path: path.join(__dirname, ".env.local") });
const db = require("./db");
const publicRoutes = require("./routes/publicRoutes");
const adminRoutes = require("./routes/adminRoutes");
const fieldRoutes = require("./routes/fieldRoutes");

const app = express();
// Route handlers can access the shared database connection through
// req.app.locals.db once database-backed features are added.
app.locals.db = db;
const port = process.env.PORT || 3000;

app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
// The manifest and future static assets are served from the public module.
app.use(express.static(path.join(__dirname, "public")));
// Public, admin, and field routers are mounted independently to keep their
// page flows and templates separated as the application grows.
app.use("/", publicRoutes);
app.use("/admin", adminRoutes);
app.use("/field", fieldRoutes);
// Handle unknown URLs only after all three modules have had a chance to match.
app.use((req, res) => res.status(404).render("public/not-found", { title: "Page not found" }));

if (require.main === module) {
  app.listen(port, () => console.log(`SRCA unified application listening on port ${port}`));
}

module.exports = app;
