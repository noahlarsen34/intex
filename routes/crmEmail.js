const { SESv2Client, SendEmailCommand } = require("@aws-sdk/client-sesv2");
const { setTimeout: delay } = require("node:timers/promises");
const { renderCrmEmail } = require("./crmEmailTemplate");

let client;
let sandboxQueue = Promise.resolve();
let nextSandboxSendAt = 0;
// Sends crm email.
async function sendCrmEmail(to, subject, message) {
  const from = process.env.CRM_EMAIL_FROM;
  const recipient = typeof to === "string" ? to.trim() : "";
  if (!from || !recipient) return false;
  const allowlist = process.env.CRM_EMAIL_ALLOWED_RECIPIENTS;
  if (allowlist !== undefined &&
      !allowlist.split(",").some(email => email.trim().toLowerCase() === recipient.toLowerCase())) {
    return false;
  }
  if (allowlist === undefined) return send(from, recipient, subject, message);

  // Controlled sandbox testing uses a single app process. Space all CRM
  // attempts, even when multiple callers enqueue them concurrently.
  const attempt = sandboxQueue.then(async () => {
    const wait = nextSandboxSendAt - performance.now();
    if (wait > 0) await delay(Math.ceil(wait));
    try {
      return await send(from, recipient, subject, message);
    } finally {
      nextSandboxSendAt = performance.now() + 1000;
    }
  });
  sandboxQueue = attempt.catch(() => {});
  return attempt;
}
// Handles send.
async function send(from, to, subject, message) {
  try {
    client ??= new SESv2Client({ region: process.env.AWS_REGION || "ap-southeast-2", maxAttempts: 1 });
    const { MessageId } = await client.send(new SendEmailCommand({
      FromEmailAddress: from,
      Destination: { ToAddresses: [to] },
      Content: { Simple: {
        Subject: { Data: subject, Charset: "UTF-8" },
        Body: {
          Text: { Data: message, Charset: "UTF-8" },
          Html: { Data: renderCrmEmail(subject, message), Charset: "UTF-8" }
        }
      } }
    }), { abortSignal: AbortSignal.timeout(4000) });
    console.info("CRM email accepted by SES:", { messageId: MessageId });
    return true;
  } catch (error) {
    console.error("CRM email delivery failed:", error.name);
    return false;
  }
}
// Sends crm email with attachments.
async function sendCrmEmailWithAttachments(to, subject, message, attachments = []) {
  if (!process.env.CRM_EMAIL_FROM || !to) return false;
  try {
    client ??= new SESv2Client({ region: process.env.AWS_REGION || "ap-southeast-2", maxAttempts: 1 });
    const boundary = `srca-${require("node:crypto").randomBytes(18).toString("hex")}`;
    // Handles encode.
    const encode = value => Buffer.from(value).toString("base64").replace(/.{1,76}/g, "$&\r\n");
    const parts = [
      `From: ${process.env.CRM_EMAIL_FROM}`, `To: ${to}`, `Subject: ${subject}`,
      "MIME-Version: 1.0", `Content-Type: multipart/mixed; boundary=\"${boundary}\"`, "",
      `--${boundary}`, "Content-Type: text/plain; charset=UTF-8", "Content-Transfer-Encoding: base64", "", encode(message)
    ];
    for (const file of attachments) {
      const filename = String(file.originalname || "attachment").replace(/[\r\n\"\\]/g, "_");
      parts.push(`--${boundary}`, `Content-Type: ${file.mimetype}; name=\"${filename}\"`,
        "Content-Transfer-Encoding: base64", `Content-Disposition: attachment; filename=\"${filename}\"`, "", encode(file.buffer));
    }
    parts.push(`--${boundary}--`, "");
    await client.send(new SendEmailCommand({
      FromEmailAddress: process.env.CRM_EMAIL_FROM,
      Destination: { ToAddresses: [to] },
      Content: { Raw: { Data: Buffer.from(parts.join("\r\n")) } }
    }), { abortSignal: AbortSignal.timeout(10000) });
    return true;
  } catch (error) {
    console.error("CRM attachment email delivery failed:", error.name);
    return false;
  }
}

module.exports = { sendCrmEmail, sendCrmEmailWithAttachments };
