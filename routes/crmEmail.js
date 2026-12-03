const { SESv2Client, SendEmailCommand } = require("@aws-sdk/client-sesv2");
const { setTimeout: delay } = require("node:timers/promises");

let client;
let sandboxQueue = Promise.resolve();
let nextSandboxSendAt = 0;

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

async function send(from, to, subject, message) {
  try {
    client ??= new SESv2Client({ region: process.env.AWS_REGION || "ap-southeast-2", maxAttempts: 1 });
    const { MessageId } = await client.send(new SendEmailCommand({
      FromEmailAddress: from,
      Destination: { ToAddresses: [to] },
      Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: message } } } }
    }), { abortSignal: AbortSignal.timeout(4000) });
    console.info("CRM email accepted by SES:", { messageId: MessageId });
    return true;
  } catch (error) {
    console.error("CRM email delivery failed:", error.name);
    return false;
  }
}

module.exports = { sendCrmEmail };
