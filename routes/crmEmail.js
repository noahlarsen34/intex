const { SESv2Client, SendEmailCommand } = require("@aws-sdk/client-sesv2");

let client;

async function sendCrmEmail(to, subject, message) {
  if (!process.env.CRM_EMAIL_FROM || !to) return false;
  try {
    client ??= new SESv2Client({ region: process.env.AWS_REGION || "ap-southeast-2", maxAttempts: 1 });
    await client.send(new SendEmailCommand({
      FromEmailAddress: process.env.CRM_EMAIL_FROM,
      Destination: { ToAddresses: [to] },
      Content: { Simple: { Subject: { Data: subject }, Body: { Text: { Data: message } } } }
    }), { abortSignal: AbortSignal.timeout(4000) });
    return true;
  } catch (error) {
    console.error("CRM email delivery failed:", error.name);
    return false;
  }
}

async function sendCrmEmailWithAttachments(to, subject, message, attachments = []) {
  if (!process.env.CRM_EMAIL_FROM || !to) return false;
  try {
    client ??= new SESv2Client({ region: process.env.AWS_REGION || "ap-southeast-2", maxAttempts: 1 });
    const boundary = `srca-${require("node:crypto").randomBytes(18).toString("hex")}`;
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
