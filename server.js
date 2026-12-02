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
const bcrypt = require("bcrypt");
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
    cookie: { sameSite: "lax" },
}));

const staffWorkspaces = new Map([
    ["Admin", "/admin"], ["Editor", "/admin"], ["Viewer", "/admin"],
    ["Field Worker", "/field"]
]);
const localStaffLogin = !isProduction && process.env.ENABLE_LOCAL_STAFF_LOGIN === "true"
    && Boolean(process.env.SECRET);

function requireWorkspace(workspace) {
    return (req, res, next) => {
        if (!localStaffLogin || !req.session.staff) return res.redirect("/login");
        if (staffWorkspaces.get(req.session.staff.role) !== workspace) {
            return res.status(403).send("Your staff role does not have access to this workspace.");
        }
        next();
    };
}

// Keep the root URL in publicRoutes so the default server and importable app
// both render views/public/home.ejs instead of shadowing it with the old preview.
// These preview handlers still precede the mounted /admin and /field routers.
app.get("/", (req, res) => {
    console.log(req.url);
    console.log(req.hostname);
    res.render("index", { loggedIn: req.session.loggedIn });
});

// Front-end previews use clearly identified mock data until the shared schema is ready.
app.get("/login", (_req, res) => res.render("admin/login", { enabled: localStaffLogin, error: null }));
app.get("/admin/login", (_req, res) => res.redirect("/login"));
app.post("/login", async (req, res, next) => {
    const renderError = (status, error) =>
        res.status(status).render("admin/login", { enabled: localStaffLogin, error });
    if (!localStaffLogin) return renderError(503, "Staff sign-in is unavailable.");

    const { email, password } = req.body ?? {};
    const invalid = () => renderError(401, "Sign-in failed. Check your staff credentials.");
    if (typeof email !== "string" || typeof password !== "string" ||
        !email.trim() || email.length > 255 || !password || Buffer.byteLength(password) > 72) return invalid();

    let user;
    try {
        user = await knex("users")
            .join("roles", "users.role_id", "roles.role_id")
            .where({ "users.email": email.trim().toLowerCase(), "users.is_active": true })
            .first("users.user_id", "users.password_hash", "users.mfa_enabled", "roles.role_name");
        if (!user || user.mfa_enabled || !staffWorkspaces.has(user.role_name) ||
            !(await bcrypt.compare(password, user.password_hash))) return invalid();
    } catch (error) {
        console.error("Staff sign-in failed:", error.code || error.name);
        return renderError(503, "Staff sign-in is temporarily unavailable.");
    }

    req.session.regenerate(error => {
        if (error) return next(error);
        req.session.staff = { id: user.user_id, role: user.role_name };
        req.session.save(error => {
            if (error) return next(error);
            res.redirect(303, staffWorkspaces.get(user.role_name));
        });
    });
});
app.post("/logout", (req, res, next) => {
    req.session.destroy(error => {
        if (error) return next(error);
        res.clearCookie("connect.sid");
        res.redirect(303, "/login");
    });
});

app.use("/admin", requireWorkspace("/admin"));
app.use("/field", requireWorkspace("/field"));
app.get("/admin", (_req, res) => res.render("admin"));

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
