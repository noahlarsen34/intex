# SR&C Website and Field App

This repository contains the public website, staff admin workspace, and mobile field reporting app for Solomon Rise & Care Association (SR&C). The app uses Express, EJS, PostgreSQL, and browser JavaScript. It is designed to support field work with limited connectivity and to publish field results only after staff review.

## Contents

- [What the app does](#what-the-app-does)
- [Technology and layout](#technology-and-layout)
- [Run locally](#run-locally)
- [Environment settings](#environment-settings)
- [Database setup](#database-setup)
- [Main workflows](#main-workflows)
- [Security and permissions](#security-and-permissions)
- [Deployment notes](#deployment-notes)
- [Known limitations and launch checklist](#known-limitations-and-launch-checklist)
- [Troubleshooting](#troubleshooting)

## What the app does

### Public website

The public site presents SR&C, its focus areas, businesses, university briefs, contact options, accountability information, and approved project data. Main pages include:

- `/` — Home
- `/about` — About SR&C
- `/our-work` and `/our-work/:pillar` — Focus areas
- `/our-businesses` — Business profiles
- `/university-projects` — University project briefs
- `/accountability` — Impact and accountability
- `/projects-map` and `/impact-map` — Published project map
- `/contact` and `/get-involved` — Inquiry paths
- `/privacy` — Privacy policy page

Public project pages and map details use published project settings and approved field entries. The accountability dashboard displays approved report totals for published projects. Some homepage and featured-project figures are still manually maintained or illustrative; do not present them as live field totals without confirming their source.

### Admin workspace

Admins and Editors use `/admin` to manage projects, review field entries, and work with inquiries. Admins also manage staff accounts and operational settings. The Relationships area is a lightweight CRM for inquiries and contacts. Admin Settings includes a collapsed view of the latest 50 audit events currently recorded by the app.

### Field app

The mobile-first field workspace is under `/field`. Staff can view assigned projects, create entries, record metrics and consent, attach photos, and sync saved work when a connection is available. The field app is installable as a progressive web app (PWA).

## Technology and layout

- **Server:** Node.js, Express 5, EJS templates
- **Database:** PostgreSQL accessed through Knex
- **Authentication:** Amazon Cognito hosted sign-in; staff authorization uses the linked PostgreSQL staff record and role
- **Sessions:** Express sessions stored in PostgreSQL when a database is configured
- **Field photo storage:** Local disk for development; Amazon S3 for production deployments
- **Maps:** Google Maps JavaScript API (optional for local use)
- **Inquiry triage:** Google Gemini API (optional; configured server-side)
- **Email:** Amazon SES v2 (optional; used for CRM email and inquiry notifications)

Useful code locations:

- `server.js` — Express startup, health routes, and route mounting
- `routes/` — authentication, public site, admin, CRM, field, and storage behavior
- `views/` — EJS pages
- `public/` — styles, browser scripts, PWA assets, and images
- `database/sql/setup.sql` — base PostgreSQL schema
- `database/sql/` — additive scripts, migrations, and local-only sample data
- `infrastructure/vpc.yaml` — foundational VPC CloudFormation template
- `.ebextensions/` — Elastic Beanstalk configuration

## Run locally

Prerequisites: Node.js, npm, and PostgreSQL.

1. From the repository folder, install dependencies:

   ```powershell
   npm install
   ```

2. Start PostgreSQL and create a local database named `intex`.

3. Create `.env.local` in the repository root. Example:

   ```env
   DATABASE_URL=postgresql://POSTGRES_USER:POSTGRES_PASSWORD@localhost:5432/intex
   PGSSL=false
   SESSION_SECRET=replace-with-a-long-random-secret
   GOOGLE_MAPS_API_KEY=your-google-maps-key
   GOOGLE_MAPS_MAP_ID=DEMO_MAP_ID
   ```

   Replace example values with your local settings. Generate a session secret with:

   ```powershell
   node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
   ```

   Keep `.env.local` private. Never commit credentials or paste them into an issue or chat. If a database password contains URL-reserved characters, URL-encode it in `DATABASE_URL`.

4. Apply the database scripts in the order listed under [Database setup](#database-setup).

5. Start the server:

   ```powershell
   npm start
   ```

   If PowerShell blocks the npm script, use `npm.cmd start`. For automatic restart during development, use `npm run dev`.

6. Open `http://localhost:3000`.

Health endpoints:

- `http://localhost:3000/health/live` — confirms the Node process is responding
- `http://localhost:3000/health/ready` — checks the database connection

## Environment settings

Set only the integrations needed for your environment. `.env.local` is loaded before `.env` in development. Production settings belong in the hosting environment or a secrets manager.

| Variable | Purpose |
| --- | --- |
| `DATABASE_URL` | PostgreSQL connection URL; preferred over split settings |
| `DATABASE_HOST`, `DATABASE_USER`, `DATABASE_PASSWORD`, `DATABASE_NAME`, `DATABASE_PORT` | Alternative PostgreSQL connection settings |
| `PGSSL` | Set `false` for a local PostgreSQL server without TLS; production uses verified TLS |
| `SESSION_SECRET` | Required session signing secret; legacy `SECRET` is also accepted |
| `PORT` | HTTP port; defaults to `3000` |
| `NODE_ENV` | Set to `production` in the hosted production environment |
| `DB_POOL_MAX` | Optional maximum PostgreSQL connection pool size |
| `GOOGLE_MAPS_API_KEY` | Optional browser key for the interactive project map |
| `GOOGLE_MAPS_MAP_ID` | Optional Google map ID; defaults to `DEMO_MAP_ID` |
| `COGNITO_USER_POOL_ID` | Cognito pool ID, such as `ap-southeast-2_...` |
| `COGNITO_CLIENT_ID`, `COGNITO_CLIENT_SECRET` | Cognito app client credentials |
| `COGNITO_DOMAIN` | Cognito hosted UI domain, using HTTPS |
| `COGNITO_REDIRECT_URI`, `COGNITO_LOGOUT_URI` | Allowed callback and logout URLs |
| `GEMINI_API_KEY` | Optional server-side key for inquiry triage suggestions |
| `GEMINI_MODEL` | Optional Gemini model override |
| `CRM_EMAIL_FROM` | Verified sender used by SES for CRM and inquiry email |
| `CRM_EMAIL_ALLOWED_RECIPIENTS` | Optional comma-separated, case-insensitive recipient allowlist for sandbox testing |
| `CRM_OVERDUE_REMINDERS_ENABLED` | Set to `true` after applying the reminder migration and testing SES. Defaults to off |
| `CRM_OVERDUE_FALLBACK_EMAIL` | Optional shared staff inbox for overdue inquiries without an active Admin or Editor owner |
| `AWS_REGION` | SES region; defaults to `ap-southeast-2` |
| `FIELD_PHOTO_STORAGE` | `local` for local development or `s3` for S3 |
| `S3_BUCKET_NAME`, `S3_REGION` | Required when photo storage uses S3 |

Apply `database/sql/add-crm-overdue-reminders.sql` after the existing Lite CRM
and operational settings migrations before enabling the reminder job. The job
runs at server startup and hourly thereafter. It uses the Admin Settings
response deadline (five business days by default, Monday through Friday in
Solomon Islands time) and matches the Relationships overdue flag. It sends to
the active owner or configured fallback inbox. Without either, the inquiry
stays in the queue. Enabling the job can send reminders for existing overdue
inquiries on its first run. Failed sends are retried on later sweeps. The
timestamp records SES acceptance, not inbox delivery.

For controlled SES sandbox testing, set the allowlist to verified test inboxes
and use a single Beanstalk instance and Node process. When the variable is
present the app spaces CRM send attempts by at least one second per process.
An empty value blocks all CRM recipients. Remove the variable to restore normal
recipient handling after leaving the sandbox. SES acceptance logs contain the
message ID, with no recipient, subject, or body.

Do not add long-lived AWS access keys to `.env.local` or source code. In AWS, use an instance or workload role with least-privilege permissions.

## Database setup

Run each SQL file in pgAdmin Query Tool or with `psql` against the local `intex` database. For a fresh database, apply the base schema and then the additive scripts in this order:

1. `database/sql/setup.sql`
2. `database/sql/add-app-sessions.sql`
3. `database/sql/migrations/001_field_offline_foundation.sql`
4. `database/sql/migrations/002_field_consent_capture.sql`
5. `database/sql/migrations/003_field_photo_storage.sql`
6. `database/sql/migrations/004_field_fractional_hours.sql`
7. `database/sql/add-lite-crm.sql`
8. `database/sql/migrations/005_inquiry_ai_triage.sql`
9. `database/sql/migrations/005_project_sites.sql`
10. `database/sql/migrations/006_project_hubs.sql`
11. `database/sql/migrations/007_project_office_assignments.sql`
12. `database/sql/migrations/007_field_gps_capture.sql`
13. `database/sql/add-accountability-document-requests.sql`
14. `database/sql/add-about-content.sql`
15. `database/sql/extend-page-content.sql`
16. `database/sql/add-cognito-staff-identity.sql`
17. `database/sql/add-field-worker.sql`
18. `database/sql/add-field-review-workflow.sql`
19. `database/sql/add-field-photo-deletion.sql`
20. `database/sql/add-public-impact-map.sql`
21. `database/sql/add-staff-field-access.sql`
22. `database/sql/migrations/003_university_name.sql`
23. `database/sql/add-university-application-tracking.sql`
24. `database/sql/add-inquiry-submitted-contact.sql`
25. `database/sql/add-crm-email-history.sql`
26. `database/sql/add-admin-operational-settings.sql`
27. `database/sql/migrations/008_inquiry_contact_details.sql`
28. `database/sql/add-field-entry-deletion.sql`

`setup.sql` creates the base tables. The later scripts add or update features. For an existing database, **do not rerun `setup.sql`**. Review `database/sql/upgrade-existing-database.sql` and apply only the scripts that database still needs. Back up a shared or production database before changing its schema, and have its database administrator apply migrations.

### Updating an existing CRM database for inquiry review

Before starting the updated app, run [008_inquiry_contact_details.sql](database/sql/migrations/008_inquiry_contact_details.sql) against each database that uses the CRM. It requires [add-lite-crm.sql](database/sql/add-lite-crm.sql) and [add-crm-email-history.sql](database/sql/add-crm-email-history.sql). If the Document Requests panel has not been installed, also run [add-accountability-document-requests.sql](database/sql/add-accountability-document-requests.sql). Both updates are included in the combined upgrade script.

The inquiry migration preserves existing records. It converts `New` to `Pending`, or to `Contacted` when a first staff response or staff-sent email is recorded. Older inquiries display their linked contact. The migration cannot recover names discarded before the update.

Local-only seed scripts are clearly named `local-*.sql`. They create synthetic sample records and test accounts. Use them only on a local database, never on shared or production data.

After setup or an upgrade, run `npm run db:check:inquiries` (or `npm.cmd run db:check:inquiries` in PowerShell) against the intended environment. This read-only check reports missing inquiry/CRM columns and pillar lookup values, with the relevant migration paths. It does not apply migrations or verify every application feature. `/health/ready` checks database connectivity only; it can pass when the schema is outdated.

## Main workflows

### Field reports and public data

1. A field worker selects an assigned project and saves an entry.
2. Entries and photos can be saved locally while offline. Completed entries sync when the device reconnects.
3. An Admin or Editor reviews the entry and approves it, requests changes, or returns it to review.
4. Only approved entries associated with published projects contribute to public project metrics. Photo display also depends on recorded consent and a non-withdrawn consent record.

People-served totals are sums across reports and may count the same person more than once. They should be labeled as reported totals, not unique individuals.

### Inquiries and CRM

Public inquiry forms save contacts and inquiries to PostgreSQL. The CRM supports ownership, statuses, notes, additional contacts, filters, history, and CSV export for Admins. Email and AI triage are optional integrations and require their own configuration.

### University briefs

Brief links preselect a brief on the university inquiry form. The current workflow records an inquiry in the CRM. It does not yet provide a separate scored application process or funding milestone management.

### Audit history

The Admin Settings page shows the latest 50 events recorded in `audit_logs`. Current events include selected field review actions, report exports, staff account actions, inquiry triage approval, and settings saves. This is not yet a complete before-and-after history of every project, content, CRM, or settings change.

## Security and permissions

- Staff routes require a valid Cognito sign-in and an active staff row linked to the Cognito subject.
- Roles are Admin, Editor, Viewer, and Field Worker. Admin/Editor/Viewer use the admin workspace; Field Worker uses the field workspace. Admins can grant additional field access where configured.
- The admin settings page and staff account management are Admin-only. CRM editing and export permissions are also role-checked.
- Session cookies are HTTP-only and `SameSite=Lax`; production cookies are Secure and assume a trusted TLS-terminating proxy.
- Apply MFA in the Cognito user pool. This repository does not configure the AWS user-pool MFA policy for you.
- Keep the S3 photo bucket private. The app serves photos only after checking project publication, entry approval, consent scope, and withdrawal status.
- The privacy page has default placeholder copy. Publish SR&C-approved privacy wording before launch.

## Deployment notes

The repository includes a VPC CloudFormation template and an Elastic Beanstalk S3 photo configuration. These files do not, by themselves, prove that a production environment is deployed or configured correctly.

Before launch, the deployment owner should verify and document:

- Elastic Beanstalk is load-balanced across at least two Availability Zones.
- The public site uses SR&C-owned custom DNS and HTTPS, with HTTP redirected to HTTPS.
- PostgreSQL is hosted on RDS or Aurora in private subnets and is reachable only from approved application/admin security groups.
- Database credentials are stored in AWS Secrets Manager and supplied to the app environment securely.
- The app has least-privilege IAM access to Cognito, S3, SES, and any other enabled AWS service.
- Automated database backups are enabled and one restore has been tested.
- Email domain SPF, DKIM, and DMARC are configured if SES email is used.
- AWS environment evidence, costs, architecture, and operating instructions are included in the final handoff.

The VPC template uses `10.20.0.0/16`, distinct from the `10.10.0.0/16` lab network. Review the template and account-specific availability zones, routes, security groups, and costs before deployment.

## Known limitations and launch checklist

- Add SR&C-approved privacy policy text.
- Verify all public results and project descriptions are sourced and labeled accurately; some content is illustrative or manually maintained.
- Confirm Cognito, MFA, SES, S3, Gemini, Maps, DNS, HTTPS, RDS backups, and IAM settings in the target AWS account.
- The university workflow currently starts as a CRM inquiry; a scored application rubric is not implemented.
- Offline retries use stable submission IDs to avoid duplicate entries. There is no user-facing workflow to resolve two different edits to the same record.
- Interrupted photo uploads retry the complete compressed photo; resumable/chunked upload is not implemented.
- The audit history lists only recorded events and does not preserve before-and-after field values.
- Measure first-load size, throttled-network speed, and WCAG 2.2 AA accessibility before launch; this README does not claim those acceptance checks have passed.
- `npm test` is a placeholder and exits with an error. No automated test suite is configured in `package.json`.

## Troubleshooting

| Symptom | Check |
| --- | --- |
| `npm start` reports `SESSION_SECRET` missing | Add a long random `SESSION_SECRET` to `.env.local` and restart |
| `EADDRINUSE` on port 3000 | Another server is already using the port; stop it with Ctrl+C in its terminal, or set a different `PORT` |
| `/health/live` works but `/health/ready` fails | Check PostgreSQL is running, the database exists, and connection settings are correct |
| Login is unavailable | Cognito environment settings must be complete, callback/logout URLs must match, and a linked active staff record must exist |
| Interactive map is blank | Check `GOOGLE_MAPS_API_KEY`, the Maps JavaScript API setup, key website restrictions, browser console errors, and restart after editing `.env.local` |
| Photos fail to upload in production | Check S3 bucket/region settings and the Elastic Beanstalk instance role policy |
| CRM email does not send | Check `CRM_EMAIL_FROM`, verified SES sender/domain, SES status, and the app's AWS role |
| AI triage is unavailable | Check `GEMINI_API_KEY`; inquiries should still be saved when AI is unavailable |
| Inquiry submission says it could not save, while `/health/ready` passes | Run `npm run db:check:inquiries`; missing `university_name` or `university_brief_id` blocks every inquiry type because all inserts include those columns |

## Handoff and ownership

SR&C should own its domain, AWS account, Google Cloud project, and any external service accounts. Transfer administrator access securely, rotate team credentials, and provide a separate runbook covering deployment, backups/restores, database migrations, staff onboarding, content publishing, field-entry review, and incident contacts.
