# Shared PostgreSQL database

The app uses Knex with PostgreSQL. Configure `DATABASE_URL` in `.env.local` for local
development, or set it as an environment variable in the hosting service. Use the
same database URL for each deployed app instance so everyone shares the same data.

```env
DATABASE_URL=postgresql://USER:PASSWORD@HOST:5432/DATABASE
PGSSL=true
```

Use `PGSSL=false` only for a local PostgreSQL server without TLS. Keep `.env.local`
private and do not commit database credentials. The connection is available in
Express handlers as `req.app.locals.db`; database tables and data-backed routes
still need to be added for specific features.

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

## Lite CRM

Apply `database/sql/add-lite-crm.sql` to the database used by the app, after the
base schema. Open **Admin → Relationships**. Admins and Editors can manage records
and assign active Admins or Editors. Viewers have read-only access. Admins alone
can export filtered results and permanently delete relationships.

Staff can record a first response separately from changing status. The inbox
flags unanswered active records after five Monday–Friday business days in
Solomon Islands time. Public holidays are not excluded. Use **Needs attention**
to also see unassigned new records and due follow-ups.

To enable email, set `CRM_EMAIL_FROM` to a verified SES sender and configure
AWS credentials with `ses:SendEmail`. The region defaults to Sydney unless
`AWS_REGION` is set. Set `CRM_DEFAULT_OWNER_ID` to an active Admin or Editor's
database user ID to auto-assign new public inquiries. Otherwise they enter the
unassigned queue. Email is attempted after the database commits and delivery
errors are logged. The contact form limits attempts per IP and normalized email
in each running app process.
