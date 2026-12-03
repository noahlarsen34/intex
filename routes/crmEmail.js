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

module.exports = { sendCrmEmail };
