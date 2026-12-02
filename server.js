let express = require("express");
let app = express();
let path = require('path');
let bodyParser = require('body-parser');
let session = require('express-session');
require("dotenv").config({
    path: [path.join(__dirname, ".env.local"), path.join(__dirname, ".env")],
    quiet: true
});
const fs = require("fs");
// Route modules provide pages outside the direct preview handlers defined below.
const publicRoutes = require("./routes/publicRoutes");
const adminRoutes = require("./routes/adminRoutes");
const fieldRoutes = require("./routes/fieldRoutes");

app.use(bodyParser.urlencoded({ extended: true }));
app.use(bodyParser.json());

// EJS templates share the views directory; browser-facing assets come from public/.
app.set("view engine", "ejs");
app.set("views", path.join(__dirname, "views"));
app.use(express.static(path.join(__dirname, "public")));

const PORT = Number(process.env.PORT) || 3000;

// This entry point builds the PostgreSQL client directly and loads the RDS CA
// certificate in production; index.js uses the optional connection in db.js.
const isProduction = process.env.NODE_ENV === "production";

const knex = require("knex")({
    client: "pg",
    connection: {
        host: process.env.DATABASE_HOST || "localhost",
        user: process.env.DATABASE_USER,
        password: process.env.DATABASE_PASSWORD,
        database: process.env.DATABASE_NAME || "intex",
        port: Number(process.env.DATABASE_PORT) || 5432,

        ssl: isProduction
            ? {
                rejectUnauthorized: true,
                ca: fs.readFileSync(
                    path.join(__dirname, "database/certs/global-bundle.pem"),
                    "utf8"
                )
            }
            : false,

        connectionTimeoutMillis: 5000
    },
    pool: {
        min: 0,
        max: 5
    },
    acquireConnectionTimeout: 10000
});

// Liveness confirms the process is running; readiness below separately checks
// that this server can reach PostgreSQL.
app.get("/health/live", (_req, res) => {
  res.status(200).json({ status: "healthy" });
});

app.get("/health/ready", async (req, res) => {
    try {
        await knex.raw("SELECT 1");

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

// Session storage is configured before request handlers so protected routes can
// read login state from req.session.
app.use(session({
    secret: process.env.SECRET || "nextrep_secret",
    resave: false,
    saveUninitialized: false,
}));

// Reusable gate for future staff-only endpoints; current preview pages do not
// invoke it yet, so the admin router remains a set of UI shells.
function requireLogin(req, res, next) {
    if (req.session.loggedIn) {
        next();
    } else {
        res.redirect("/");
    }
}

// Keep the root URL in publicRoutes so the default server and importable app
// both render views/public/home.ejs instead of shadowing it with the old preview.
// These preview handlers still precede the mounted /admin and /field routers.
app.get("/admin", (_req, res) => res.render("admin"));
app.get("/field", (_req, res) => res.render("field"));

// Share the configured database client with mounted handlers, then route all
// URLs not consumed by the preview handlers through their feature modules.
app.locals.db = knex;
app.use("/", publicRoutes);
app.use("/admin", adminRoutes);
app.use("/field", fieldRoutes);
app.use((_req, res) => res.status(404).render("public/not-found", { title: "Page not found" }));

const server = app.listen(PORT, "0.0.0.0", () => {
  console.log(`Server listening on port ${PORT}`);
});

server.on("error", (error) => {
  console.error("Server failed to start:", error);
  process.exit(1);
});
