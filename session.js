const session = require("express-session");
const PostgresSessionStore = require("./session-store");

const SESSION_COOKIE_NAME = "connect.sid";
const SESSION_MAX_AGE_MS = 8 * 60 * 60 * 1000;
// Configures session.
function configureSession(app, db) {
  const isProduction = process.env.NODE_ENV === "production";
  const secret = process.env.SESSION_SECRET || process.env.SECRET;

  if (!secret) {
    throw new Error("Set SESSION_SECRET (or the existing SECRET) before starting the app.");
  }
  if (isProduction && !db) {
    throw new Error("A PostgreSQL connection is required for production session storage.");
  }

  // The production app is expected to run behind one trusted TLS-terminating
  // proxy (for example, an AWS load balancer). This lets Express recognize the
  // original HTTPS request when setting Secure cookies.
  app.set("trust proxy", isProduction ? 1 : false);

  const store = db ? new PostgresSessionStore(db) : new session.MemoryStore();
  if (!isProduction && !db) {
    console.warn("PostgreSQL is unavailable; development sessions are temporary and stored in memory.");
  }

  app.use(session({
    name: SESSION_COOKIE_NAME,
    secret,
    store,
    resave: false,
    saveUninitialized: false,
    rolling: false,
    cookie: {
      httpOnly: true,
      secure: isProduction,
      sameSite: "lax",
      path: "/",
      maxAge: SESSION_MAX_AGE_MS
    }
  }));

  return { cookieName: SESSION_COOKIE_NAME };
}

module.exports = configureSession;
