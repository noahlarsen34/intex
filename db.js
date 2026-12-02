const knex = require("knex");
const fs = require("fs");
const path = require("path");

// One Knex client is shared by sessions and route handlers. Prefer DATABASE_URL;
// the split settings remain supported for existing local and AWS deployments.
const databaseUrl = process.env.DATABASE_URL;
const isProduction = process.env.NODE_ENV === "production";
const hasSplitConfig = [
  "DATABASE_HOST", "DATABASE_USER", "DATABASE_PASSWORD", "DATABASE_NAME", "DATABASE_PORT"
].some(name => Boolean(process.env[name]));

let db = null;
if (databaseUrl || hasSplitConfig) {
  const ssl = isProduction
    ? {
        rejectUnauthorized: true,
        ca: fs.readFileSync(path.join(__dirname, "database/certs/global-bundle.pem"), "utf8"),
      }
    : databaseUrl && process.env.PGSSL !== "false"
      ? { rejectUnauthorized: false }
      : false;

  const connection = databaseUrl
    ? { connectionString: databaseUrl, ssl }
    : {
        host: process.env.DATABASE_HOST || "localhost",
        user: process.env.DATABASE_USER,
        password: process.env.DATABASE_PASSWORD,
        database: process.env.DATABASE_NAME || "intex",
        port: Number(process.env.DATABASE_PORT) || 5432,
        ssl,
        connectionTimeoutMillis: 5000,
      };

  db = knex({
    client: "pg",
    connection,
    pool: {
      min: 0,
      max: Number(process.env.DB_POOL_MAX) || (databaseUrl ? 10 : 5),
    },
    acquireConnectionTimeout: 10000,
  });
}

module.exports = db;
