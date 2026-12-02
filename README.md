# Shared PostgreSQL database

The app uses Knex with PostgreSQL. Configure `DATABASE_URL` in `.env.local` for local
development, or set it as an environment variable in the hosting service. Use the
same database URL for each deployed app instance so everyone shares the same data.

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE
PGSSL=true
```

Use `PGSSL=false` only for a local PostgreSQL server without TLS. Keep `.env.local`
private and do not commit database credentials. Express handlers can use the
connection through `req.app.locals.db`.

## Run the app locally

These steps use PostgreSQL on your computer. In the examples, replace the database
username and password with your own local PostgreSQL credentials. Do not put real
credentials in this README or commit `.env.local`.

1. Install the project dependencies from the repository folder:

   ```powershell
   npm install
   ```

2. Start PostgreSQL and create a local database named `intex` (in pgAdmin, use
   **Databases > Create > Database**).

3. Create `.env.local` in the repository folder with these settings:

   ```env
   DATABASE_URL=postgresql://POSTGRES_USER:POSTGRES_PASSWORD@localhost:5432/intex
   PGSSL=false
   SESSION_SECRET=replace-with-a-long-random-secret
   GOOGLE_MAPS_API_KEY=your-browser-restricted-google-maps-key
   GOOGLE_MAPS_MAP_ID=DEMO_MAP_ID
   ```

   Generate a secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   and paste the result after `SESSION_SECRET=`. If your PostgreSQL password contains
   URL-reserved characters, URL-encode the password in `DATABASE_URL`. `PGSSL=false`
   is for local PostgreSQL only. The map key is used in the browser. Restrict a
   standard key to the Maps JavaScript API and your website referrers. Google's
   no-cost Maps Demo Key supports limited prototyping without billing and has
   daily quotas; a standard production key requires billing. `DEMO_MAP_ID` is for
   development; configure a map ID in Google Cloud for a deployed site.

4. Apply the database schema and migrations, in this order, using pgAdmin's Query
   Tool or `psql`:

   - `database/sql/setup.sql`
   - `database/sql/add-about-content.sql`
   - `database/sql/extend-page-content.sql`
   - `database/sql/add-field-worker.sql`
   - `database/sql/add-public-impact-map.sql`

   For pgAdmin, open the `intex` database, open **Query Tool**, then open and run
   each file in order. The session table, `app_sessions`, is created automatically
   the first time the app saves a session.

   To add a project to the public map, set `project_public_description`,
   `project_location_name`, `project_area`, `project_public_status`, `project_lat`,
   and `project_lng` in `projects_businesses`, then set `project_is_published` to
   `TRUE` after review. `project_area` supplies the Area filter. The map uses these
   project-level coordinates and displays recent impact figures from approved
   `field_entries`. It shows a photo only when the associated media consent has
   not been withdrawn. Use the admin review process before publishing project
   details or approving a report for public display.

5. If you need to try the local Admin or Field Worker sign-in, add this setting to
   `.env.local`:

   ```env
   ENABLE_LOCAL_STAFF_LOGIN=true
   ```

   Then run `database/sql/local-test-accounts.sql` against your local `intex`
   database. This script is only for local development; never run it against a
   shared or production database. Local staff sign-in is disabled unless this flag
   is set, so the fields on `/login` will otherwise be unavailable. The Admin and
   Field Worker entry points use this same sign-in page. The script stores password
   hashes; get the test passwords from the project maintainer.

6. To test the impact map, make sure `database/sql/local-test-accounts.sql` has
   been run, then run `database/sql/local-impact-map-demo.sql` against your local
   database. It creates three clearly labeled synthetic map projects and approved
   sample metrics. This seed marks those demo projects as published so they appear
   on the map. If you already ran the map migration and demo seed, rerun
   `database/sql/add-public-impact-map.sql` and `database/sql/local-impact-map-demo.sql`
   to add and populate the new Area filter field. Never run the demo seed against
   a shared or production database. Refresh `/impact` after seeding.

7. Start the server:

   ```powershell
   npm start
   ```

   In PowerShell, if `npm` is blocked by the script execution policy, use
   `npm.cmd start` instead.

   Open `http://localhost:3000`. If the server starts but database-backed pages or
   sign-in fail, check that PostgreSQL is running, the database exists, and
   `DATABASE_URL` has the correct local host, port, database, username, and password.

## Staff sessions

The app signs an HTTP-only `connect.sid` cookie that contains only a session ID;
staff session data is stored in PostgreSQL in the `app_sessions` table. The app
creates that table when it first needs to save a session. Set `SESSION_SECRET`
to a long, random value in each environment. The existing `SECRET` variable is
still accepted for compatibility. Production cookies are marked `Secure` and
assume the app is behind one trusted TLS-terminating proxy. Sessions expire
after eight hours. The main `server.js` entry point uses its configured
PostgreSQL connection for sessions. The importable `index.js` entry point uses
an in-memory store in development only when `DATABASE_URL` is not set.
