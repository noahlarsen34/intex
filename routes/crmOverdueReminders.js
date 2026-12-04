const { sendCrmEmail } = require("./crmEmail");
const { day, inactiveStatuses, isResponseOverdue } = require("./crmResponseDeadline");
const { loadOperationalSettings } = require("./operationalSettings");
// Handles unanswered.
function unanswered(db) {
  return db("inquiries").whereNull("first_response_at").whereNull("overdue_reminder_sent_at")
    .whereNotIn("inquiry_status", inactiveStatuses);
}
// Sends overdue reminders.
async function sendOverdueReminders(db, {
  now = new Date(), send = sendCrmEmail, fallbackEmail = process.env.CRM_OVERDUE_FALLBACK_EMAIL
} = {}) {
  const { crmResponseSlaDays } = await loadOperationalSettings(db);
  const today = day.format(now);
  const candidates = await unanswered(db).select("inquiry_id", "submitted_at", "inquiry_status", "first_response_at")
    .orderBy("submitted_at");
  let sent = 0;
  for (const candidate of candidates) {
    if (!isResponseOverdue(candidate, crmResponseSlaDays, today)) continue;
    try {
      const accepted = await db.transaction(async trx => {
        // Recheck under a row lock so overlapping app instances cannot both send.
        const row = await unanswered(trx).where("inquiry_id", candidate.inquiry_id).forUpdate().skipLocked().first();
        if (!row || !isResponseOverdue(row, crmResponseSlaDays, today)) return false;
        const owner = row.assigned_owner_id && await trx("users as u").join("roles as r", "r.role_id", "u.role_id")
          .where({ "u.user_id": row.assigned_owner_id, "u.is_active": true })
          .whereIn("r.role_name", ["Admin", "Editor"]).first("u.email");
        const recipient = owner?.email || fallbackEmail?.trim();
        if (!recipient) return false;
        if (!await send(recipient, "SRCA inquiry overdue for a first response",
          `Inquiry #${row.inquiry_id} is overdue for its first staff response. Open Admin → Relationships → Needs attention to review the inquiry and record your response.`)) return false;
        await trx("inquiries").where("inquiry_id", row.inquiry_id).update({ overdue_reminder_sent_at: trx.fn.now() });
        return true;
      });
      if (accepted) sent++;
    } catch (error) {
      console.error("CRM overdue reminder failed:", { inquiryId: candidate.inquiry_id, code: error.code || error.name });
    }
  }
  return sent;
}
// Handles start overdue reminders.
function startOverdueReminders(db) {
  if (!db || process.env.CRM_OVERDUE_REMINDERS_ENABLED !== "true" || !process.env.CRM_EMAIL_FROM) return;
  let running = false;
  // Handles run.
  async function run() {
    if (running) return;
    running = true;
    try {
      const sent = await sendOverdueReminders(db);
      if (sent) console.info("CRM overdue reminders accepted by SES:", sent);
    } catch (error) {
      console.error("CRM overdue reminder sweep failed:", error.code || error.name);
    } finally {
      running = false;
    }
  }
  const timer = setInterval(run, 60 * 60 * 1000);
  timer.unref();
  void run();
  return () => clearInterval(timer);
}

module.exports = { sendOverdueReminders, startOverdueReminders };
