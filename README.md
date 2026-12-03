# Shared PostgreSQL database

The app uses one Knex connection shared by sessions and route handlers. Prefer
`DATABASE_URL` in `.env.local` or the hosting environment. Existing deployments
can continue using `DATABASE_HOST`, `DATABASE_USER`, `DATABASE_PASSWORD`,
`DATABASE_NAME`, and `DATABASE_PORT`. If both forms are set, `DATABASE_URL` takes
precedence. Configure every app instance to use the same PostgreSQL database.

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
   GEMINI_API_KEY=your-server-side-gemini-api-key
   ```

   Generate a secret with `node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"`
   and paste the result after `SESSION_SECRET=`. If your PostgreSQL password contains
   URL-reserved characters, URL-encode the password in `DATABASE_URL`. `PGSSL=false`
   is for local PostgreSQL only. The map key is used in the browser. Restrict a
   standard key to the Maps JavaScript API and your website referrers. Google's
   no-cost Maps Demo Key supports limited prototyping without billing and has
   daily quotas; a standard production key requires billing. `DEMO_MAP_ID` is for
   development; configure a map ID in Google Cloud for a deployed site.

4. For a new database, apply the schema and migrations in this order using
   pgAdmin's Query Tool or `psql`:

   - `database/sql/setup.sql`
   - `database/sql/add-app-sessions.sql`
   - `database/sql/migrations/001_field_offline_foundation.sql`
   - `database/sql/migrations/002_field_consent_capture.sql`
   - `database/sql/migrations/003_field_photo_storage.sql`
   - `database/sql/migrations/004_field_fractional_hours.sql`
   - `database/sql/add-lite-crm.sql`
   - `database/sql/migrations/005_inquiry_ai_triage.sql`
   - `database/sql/migrations/005_project_sites.sql`
   - `database/sql/migrations/006_project_hubs.sql`
   - `database/sql/migrations/007_field_gps_capture.sql`
   - `database/sql/add-about-content.sql`
   - `database/sql/extend-page-content.sql`
   - `database/sql/add-cognito-staff-identity.sql`
   - `database/sql/add-field-worker.sql`
   - `database/sql/add-field-review-workflow.sql`
   - `database/sql/add-field-photo-deletion.sql`
   - `database/sql/add-public-impact-map.sql`

   The inquiry AI triage migration adds the fields and review log table required
   by the CRM. For existing databases, the consolidated
   `database/sql/upgrade-existing-database.sql` script includes this migration.

   `setup.sql` already includes the Cognito, Field Worker, and field sync schema
   for a fresh database; the additive scripts are safe to run afterward. For an
   existing database, do not rerun `setup.sql`; apply only the additive scripts it
   still needs. In particular, run `add-cognito-staff-identity.sql` before using
   Cognito sign-in on a database created before those columns were added.

   For pgAdmin, open the `intex` database, open **Query Tool**, then open and run
   each file in order. Apply `add-app-sessions.sql` before starting the app.

## Field draft sync

Completed drafts are stored in IndexedDB alongside photos and posted to the
authenticated field API when the sync server and database are reachable. The
app probes `/health/ready` on startup, when connectivity returns, when it becomes
visible, and once per minute while open. On browsers with one-off Background
Sync, the service worker can also retry the queue after the app closes; browsers
control when this happens, so the in-app retry remains as a fallback. Incomplete
drafts stay on the device. Server inserts use a stable submission UUID so retries
do not create duplicate entries. Photos remain in IndexedDB until upload succeeds,
and a retry sends the whole compressed photo again rather than resuming partway.
Existing drafts are copied from `localStorage` into IndexedDB on the next field
app visit.

Field entries request a location fix the first time a draft is saved. Staff can
see the coordinates, reported accuracy, and capture time, then use **Update
coordinates** to request a fresh fix. Ordinary draft saves preserve the last
captured location. A denied permission or unavailable fix does not prevent saving;
staff can retry from the button after enabling device/browser location. Location
is captured by the browser's geolocation service while the app is open and may
work without a network connection, depending on the device's location providers.
Coordinates and fix metadata stay in the local draft until the existing sync
uploads them to `field_entries`. Apply `database/sql/migrations/007_field_gps_capture.sql`
to existing databases before deploying this sync change.

For local development, photo files use disk storage under `var/field-media/`
(ignored by Git). `FIELD_PHOTO_STORAGE=local` selects this mode explicitly, and
the app defaults to local storage outside production. Elastic Beanstalk uses
`.ebextensions/field-photos.config` to select S3 and set the existing bucket and
region. The S3 client uses the EC2 instance profile credentials; do not set
long-lived AWS keys in application environment variables. Keep the bucket
private. App object keys are generated as `field-photos/<media-id>.jpg`.

Attach the policy in `infrastructure/field-photos-s3-policy.json` to the
Elastic Beanstalk EC2 role `srca-eb-ec2-role`. The app uses prefix-scoped
`s3:PutObject`, `s3:GetObject`, and `s3:DeleteObject`; it does not need to list
the bucket. Uploads use conditional writes so retries cannot replace an existing
photo. Apply `database/sql/add-field-photo-deletion.sql` before deploying. Consent
withdrawal commits before object deletion. If deletion fails, use **Retry photo
deletion** on the withdrawn entry in Field Review. For versioned buckets, ordinary
deletion hides the current object; historical versions require a separate purge
or lifecycle policy consistent with your retention requirements.
Uploads remain server-side, so S3 CORS is not needed for the field app. The
field app keeps compressed photos in IndexedDB and removes them only after both
the entry and its photo upload succeed, or when the user removes the saved
draft/photo. Retries reuse the same media ID and object key.

### Field photo rollout to RDS

Run the following read-only checks in the production application database as
the database administrator:

```sql
SELECT current_database(), current_user, inet_server_addr();

SELECT to_regclass('public.field_project_assignments') AS assignments;

SELECT table_name, column_name, data_type, is_nullable, column_default
FROM information_schema.columns
WHERE table_schema = 'public'
  AND (table_name, column_name) IN (
    ('field_entries', 'client_submission_id'),
    ('field_entries', 'gps_lat'),
    ('field_entries', 'gps_long'),
    ('field_entries', 'gps_accuracy_m'),
    ('field_entries', 'gps_captured_at'),
    ('field_entries', 'review_note'),
    ('field_entries', 'reviewed_at'),
    ('media_consent', 'file_url'),
    ('media_consent', 'consent_given'),
    ('media_consent', 'consent_scope'),
    ('media_consent', 'withdrawn_at'),
    ('media_consent', 'storage_key'),
    ('media_consent', 'file_content_type'),
    ('media_consent', 'file_size_bytes'),
    ('media_consent', 'photo_expected'),
    ('media_consent', 'photo_deleted_at'),
    ('projects_businesses', 'project_is_published')
  )
ORDER BY table_name, column_name;

SELECT tablename, indexname, indexdef
FROM pg_indexes
WHERE schemaname = 'public'
  AND indexname IN ('uq_field_project_assignment_active',
    'uq_field_entries_client_submission_id', 'uq_media_consent_storage_key',
    'field_entries_review_queue_idx');

SELECT conname, pg_get_constraintdef(oid) AS definition
FROM pg_constraint
WHERE conrelid = 'public.field_entries'::regclass
  AND conname = 'field_entries_review_status_check';
```

Apply the missing scripts in this order, as the database administrator:

1. `database/sql/migrations/001_field_offline_foundation.sql` if the
   assignments table, UUID column, or corresponding unique indexes are absent.
2. `database/sql/migrations/002_field_consent_capture.sql` if `file_url` is
   still required or `consent_given` is absent, nullable, or has a default.
3. `database/sql/migrations/003_field_photo_storage.sql` if the storage
   metadata columns or unique storage key index are absent.
4. `database/sql/add-field-review-workflow.sql` if review columns, consent
   scope, or the review queue index are absent, or the status constraint lacks
   `changes_requested` and `withdrawn`.
5. `database/sql/add-field-photo-deletion.sql` for `photo_expected` and
   `photo_deleted_at`, unless both columns are already present.
6. `database/sql/migrations/007_field_gps_capture.sql` for the GPS accuracy and
   capture timestamp columns, unless both are already present.

The baseline `setup.sql` already incorporates steps 1–3, the two new columns in
step 5, and the GPS metadata columns in step 6. It still needs step 4. Existing databases that ran the
previous combined upgrade should only need step 5 for this change. Do not run
`setup.sql` against production. Legacy consent rows may have a null
`photo_expected` because the original submission did not record that flag.

This change introduces no new database privilege if `srca_app` already has
table-level privileges for the Field sync and review workflows. Those privileges
cover the two added columns. After migration, verify the effective privileges:

```sql
SELECT
  has_schema_privilege('srca_app', 'public', 'USAGE') AS schema_usage,
  has_table_privilege('srca_app', 'public.projects_businesses', 'SELECT') AS projects_read,
  has_table_privilege('srca_app', 'public.field_entries', 'SELECT') AS entries_read,
  has_table_privilege('srca_app', 'public.field_entries', 'INSERT') AS entries_insert,
  has_table_privilege('srca_app', 'public.field_entries', 'UPDATE') AS entries_update,
  has_table_privilege('srca_app', 'public.media_consent', 'SELECT') AS media_read,
  has_table_privilege('srca_app', 'public.media_consent', 'INSERT') AS media_insert,
  has_table_privilege('srca_app', 'public.media_consent', 'UPDATE') AS media_update,
  has_table_privilege('srca_app', 'public.audit_logs', 'INSERT') AS audit_insert,
  has_sequence_privilege('srca_app',
    pg_get_serial_sequence('public.field_entries', 'entry_id'), 'USAGE') AS entry_ids,
  has_sequence_privilege('srca_app',
    pg_get_serial_sequence('public.media_consent', 'media_id'), 'USAGE') AS media_ids,
  has_sequence_privilege('srca_app',
    pg_get_serial_sequence('public.audit_logs', 'log_id'), 'USAGE') AS audit_ids;
```

If missing, grant only the applicable permissions for these operations. The
sequence names below are the defaults from `setup.sql`:

```sql
GRANT USAGE ON SCHEMA public TO srca_app;
GRANT SELECT ON public.projects_businesses TO srca_app;
GRANT SELECT, INSERT, UPDATE ON public.field_entries, public.media_consent TO srca_app;
GRANT INSERT ON public.audit_logs TO srca_app;
GRANT USAGE ON SEQUENCE public.field_entries_entry_id_seq,
  public.media_consent_media_id_seq, public.audit_logs_log_id_seq TO srca_app;
```

There is no new Beanstalk variable. Verify `FIELD_PHOTO_STORAGE=s3`,
`S3_BUCKET_NAME=srca-field-photos-4-10`, and `S3_REGION=ap-southeast-2`.
For local testing, set `FIELD_PHOTO_STORAGE=local`.

- **Local:** Save a photo offline, reconnect, and retry sync. Confirm one entry,
  one consent row, and one photo on disk. Verify a corrupt JPEG or an image over
  850 KiB is rejected. Confirm the owner and Admin can preview, another field
  worker cannot, and public access requires approval, a published project, and
  public-display consent. Withdraw and check that all photo routes return 404
  and the local file is gone.
- **Production:** After migration and deployment, use a non-sensitive
  test photo on a test project. Verify the permanent key in PostgreSQL, the
  private object under `field-photos/`, and the same access rules. Withdraw
  consent, confirm the routes return 404, and verify deletion in S3 with an
  authorized operator account. If deletion is pending, fix the S3 permission
  or connectivity issue and use **Retry photo deletion** in Field Review.

5. Configure Cognito staff sign-in in `.env.local`:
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
   COGNITO_USER_POOL_ID=region_pool-id
   COGNITO_CLIENT_ID=app-client-id
   COGNITO_CLIENT_SECRET=app-client-secret
   COGNITO_DOMAIN=https://your-prefix.auth.region.amazoncognito.com
   COGNITO_REDIRECT_URI=http://localhost:3000/auth/callback
   COGNITO_LOGOUT_URI=http://localhost:3000/login
   ```

   Add the callback and logout URLs to the Cognito app client's allowed URLs. Use
   matching HTTPS URLs in hosted environments. Staff records in PostgreSQL must be
   active and linked to their Cognito subject in `users.cognito_sub`; the Admin
   staff-account workflow creates that link. Configure MFA in the Cognito user pool.

   For local test accounts, run `database/sql/local-test-accounts.sql` against your
   local `intex` database. Never run it against a shared or production database.
   Local staff sign-in is disabled unless Cognito is configured. The script stores
   password hashes; get the test passwords from the project maintainer.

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
staff session data is stored in PostgreSQL in `public.app_sessions`. Set `SESSION_SECRET`
to a long, random value in each environment. The existing `SECRET` variable is
still accepted for compatibility. Production cookies are marked `Secure` and
assume the app is behind one trusted TLS-terminating proxy. Sessions expire
after eight hours. The main `server.js` entry point uses its configured
PostgreSQL connection for sessions. The importable `index.js` entry point uses
an in-memory store in development only when `DATABASE_URL` is not set.

### Production database provisioning

Run `database/sql/add-app-sessions.sql` against the app's RDS database as the
database administrator before deploying. The script can be rerun against an
existing compatible session table and preserves its rows. Then ensure the app
role has database connection access and the following permissions:

```sql
GRANT USAGE ON SCHEMA public TO srca_app;
GRANT SELECT, INSERT, UPDATE, DELETE ON TABLE public.app_sessions TO srca_app;
```

The session store requires no schema `CREATE`, table ownership, or sequence
grants. Keep the app's existing permissions for its other tables and run
schema migrations separately as an administrator.

## Lite CRM

Apply `database/sql/add-lite-crm.sql` to the database used by the app, after the
base schema. Open **Admin → Relationships**. Admins and Editors can manage records
and assign active Admins or Editors. Viewers have read-only access. Admins alone
can export filtered results and permanently delete relationships.

Staff can record a first response separately from changing status. The inbox
flags unanswered active records after the response target configured in Admin
Settings (five Monday-Friday business days by default) in Solomon Islands time.
Public holidays are not excluded. Use **Needs attention** to also see unassigned
new records and due follow-ups.

To enable email, set `CRM_EMAIL_FROM` to a verified SES sender and configure
AWS credentials with `ses:SendEmail`. The region defaults to Sydney unless
`AWS_REGION` is set. Admin Settings controls the default relationship owner,
response target, acknowledgement and assignment templates, and outgoing email
signature. If no owner override is saved, `CRM_DEFAULT_OWNER_ID` remains the
fallback. Email is attempted after the database commits and delivery errors are
logged. The contact form limits attempts per IP and normalized email in each
running app process.

Admins and Editors can use **Email contact** on a relationship to send a message
from the configured SRCA address. Successfully sent messages are added to that
relationship's email history. Automatic public inquiry acknowledgements are also
recorded there. Staff can log emails received outside the app from the relationship
record. Viewers can review history but cannot send or log emails.
Apply `database/sql/add-crm-email-history.sql` after `add-lite-crm.sql`; it also
copies earlier CRM sent-email notes into the new history where possible.
Apply `database/sql/add-admin-operational-settings.sql` after the CRM schema to
enable the Admin Settings page.

### AI inquiry triage

Set `GEMINI_API_KEY` in the server environment to enable AI suggestions for new
public inquiries. The server uses `gemini-3.5-flash-lite` by default; set
`GEMINI_MODEL` to select another supported model. Keep the key server-side and
apply `database/sql/migrations/005_inquiry_ai_triage.sql` before enabling the
feature. If the key is absent or a model request fails, the inquiry still saves
with fallback triage values. Staff review and approve every AI suggestion before
it is treated as reviewed. When enabled, the inquiry message and selected form
details are sent to Google's Gemini API for classification.

To track university project brief applications, apply
`database/sql/add-university-application-tracking.sql` after `add-lite-crm.sql`.
The **Apply for This Brief** links preselect a brief on the university inquiry form.
Submitted applications appear in Relationships with their brief ID and title, can
be filtered by brief, and use the existing inquiry statuses (`New`, `Contacted`,
`In conversation`, `Partner/Donor`, and `Closed`) for follow-up.
