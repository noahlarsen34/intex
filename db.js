const knex = require("knex");
const fs = require("fs");
const path = require("path");

// index.js shares this Knex client through app.locals; without a URL the
// application can still serve its pages without database-backed features.
// Set DATABASE_URL in the environment where the app runs. Every app instance
// using the same URL will read and write to the same PostgreSQL database.
const databaseUrl = process.env.DATABASE_URL;
const isProduction = process.env.NODE_ENV === "production";

const db = databaseUrl
  ? knex({
      client: "pg",
      connection: {
        connectionString: databaseUrl,
        // Hosted PostgreSQL providers commonly require TLS. Set
        // PGSSL=false for a local database that does not use TLS.
        ssl: isProduction
          ? {
              rejectUnauthorized: true,
              ca: fs.readFileSync(path.join(__dirname, "database/certs/global-bundle.pem"), "utf8"),
            }
          : process.env.PGSSL === "false" ? false : { rejectUnauthorized: false },
      },
      pool: { min: 0, max: Number(process.env.DB_POOL_MAX) || 10 },
    })
  : null;

module.exports = db;
