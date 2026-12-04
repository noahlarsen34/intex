const assert = require("node:assert/strict");
const { before, after, beforeEach, test } = require("node:test");
const knex = require("knex");
const { sendOverdueReminders } = require("../routes/crmOverdueReminders");

const socket = process.env.CRM_TEST_SOCKET;
const db = /^\/tmp\/srca-crm-test\.[a-zA-Z0-9]+$/.test(socket || "") && knex({
  client: "pg",
  connection: { host: socket, port: 5432, user: "srca_test", database: "postgres" }
});
if (!db) throw new Error("Run this test through bash tests/run-crm-reminders.sh.");

// Monday in Solomon Islands time. For a Thursday submission, Friday is day one
// and the deadline is still open on Monday with a two-business-day SLA.
const now = new Date("2026-12-07T00:00:00Z");
const ownerEmail = "owner@example.test";
const fallbackEmail = "fallback@example.test";
let contactId;
let ownerId;

before(async () => {
  const role = await db("roles").where("role_name", "Editor").first("role_id");
  const [owner] = await db("users").insert({
    role_id: role.role_id, email: ownerEmail, first_name: "Test", last_name: "Owner"
  }).returning("user_id");
  ownerId = owner.user_id;
  const [contact] = await db("contacts").insert({
    contact_email: "contact@example.test", contact_first: "Test", contact_last: "Contact"
  }).returning("contact_id");
  contactId = contact.contact_id;
  await db("app_settings").where("settings_id", 1).update({ crm_response_sla_business_days: 2 });
});

beforeEach(() => db("inquiries").del());
after(() => db.destroy());
// Handles inquiry.
async function inquiry(fields = {}) {
  const [row] = await db("inquiries").insert({
    contact_id: contactId, inquiry_type: "Other", message: "Synthetic test inquiry",
    submitted_at: "2026-12-02T00:00:00Z", ...fields
  }).returning("inquiry_id");
  return row.inquiry_id;
}
// Handles sent at.
const sentAt = async id => (await db("inquiries").where("inquiry_id", id).first()).overdue_reminder_sent_at;
// Handles sweep.
const sweep = (send, fallback = "") => sendOverdueReminders(db, { now, send, fallbackEmail: fallback });

test("sends an overdue inquiry to the assigned owner, records acceptance, and suppresses a second send", async () => {
  const id = await inquiry({ assigned_owner_id: ownerId });
  const calls = [];
  // Handles send.
  const send = async (to, subject, message) => { calls.push({ to, subject, message }); return true; };
  assert.equal(await sweep(send, fallbackEmail), 1);
  assert.ok(await sentAt(id) instanceof Date);
  assert.equal(await sweep(send, fallbackEmail), 0);
  assert.equal(calls.length, 1);
  assert.equal(calls[0].to, ownerEmail);
  assert.ok(calls[0].message.includes(`Inquiry #${id}`));
});

test("uses the configured fallback for an unassigned overdue inquiry", async () => {
  const id = await inquiry();
  const recipients = [];
  assert.equal(await sweep(async to => { recipients.push(to); return true; }, fallbackEmail), 1);
  assert.deepEqual(recipients, [fallbackEmail]);
  assert.ok(await sentAt(id) instanceof Date);
});

test("leaves a failed send unmarked so a later sweep can retry", async () => {
  const id = await inquiry({ assigned_owner_id: ownerId });
  let attempted = false;
  assert.equal(await sweep(async () => { attempted = true; return false; }), 0);
  assert.ok(attempted);
  assert.equal(await sentAt(id), null);
  assert.equal(await sweep(async () => true), 1);
  assert.ok(await sentAt(id) instanceof Date);
});

test("skips recent, due-today, answered, closed, and unassigned inquiries without a fallback", async () => {
  const ids = await Promise.all([
    inquiry({ assigned_owner_id: ownerId, submitted_at: now }),
    inquiry({ assigned_owner_id: ownerId, submitted_at: "2026-12-03T00:00:00Z" }),
    inquiry({ assigned_owner_id: ownerId, first_response_at: now }),
    inquiry({ assigned_owner_id: ownerId, inquiry_status: "Closed" }),
    inquiry()
  ]);
  let attempts = 0;
  assert.equal(await sweep(async () => { attempts++; return true; }), 0);
  assert.equal(attempts, 0);
  for (const id of ids) assert.equal(await sentAt(id), null);
});

test("overlapping sweeps make only one send attempt", async () => {
  await inquiry({ assigned_owner_id: ownerId });
  let attempts = 0;
  // Handles send.
  const send = async () => { attempts++; return true; };
  const results = await Promise.all([sweep(send), sweep(send)]);
  assert.equal(results[0] + results[1], 1);
  assert.equal(attempts, 1);
});

test("live SES accepts one synthetic reminder and suppresses a repeat", {
  skip: process.env.CRM_TEST_LIVE_SES !== "true"
}, async () => {
  const sender = process.env.CRM_EMAIL_FROM?.trim();
  const recipient = process.env.CRM_TEST_SES_RECIPIENT?.trim();
  const allowed = process.env.CRM_EMAIL_ALLOWED_RECIPIENTS?.split(",").map(email => email.trim().toLowerCase());
  assert.ok(sender && recipient && allowed?.length === 1 && allowed[0] === recipient.toLowerCase(),
    "Set CRM_EMAIL_FROM and set CRM_TEST_SES_RECIPIENT and CRM_EMAIL_ALLOWED_RECIPIENTS to the same verified test inbox.");
  assert.equal(process.env.AWS_REGION || "ap-southeast-2", "ap-southeast-2");
  const id = await inquiry();
  assert.equal(await sendOverdueReminders(db, { now, fallbackEmail: recipient }), 1);
  assert.ok(await sentAt(id) instanceof Date);
  assert.equal(await sendOverdueReminders(db, { now, fallbackEmail: recipient }), 0);
});
