const knex = require("knex");

// index.js shares this Knex client through app.locals; without a URL the
// application can still serve its pages without database-backed features.
// Set DATABASE_URL in the environment where the app runs. Every app instance
// using the same URL will read and write to the same PostgreSQL database.
const databaseUrl = process.env.DATABASE_URL;
PGSSL=false;

const db = databaseUrl
  ? knex({
      client: "pg",
      connection: {
        connectionString: databaseUrl,
        // Hosted PostgreSQL providers commonly require TLS. Set
        // PGSSL=false for a local database that does not use TLS.
        ssl: process.env.PGSSL === "false" ? false : { rejectUnauthorized: false },
      },
      pool: { min: 0, max: Number(process.env.DB_POOL_MAX) || 10 },
    })
  : null;

module.exports = db;
