const assert = require("node:assert/strict");
const { test } = require("node:test");
const { SESv2Client } = require("@aws-sdk/client-sesv2");
const { sendCrmEmail } = require("../routes/crmEmail");

test("SES receives branded, escaped HTML and the original plain text", async t => {
  const subject = 'Inquiry from <Alex> & "team"';
  const message = "Hello <script>alert(1)</script>\r\n\r\nThanks, O’Neil & team.";
  const send = t.mock.method(SESv2Client.prototype, "send", async () => ({ MessageId: "mock-message" }));
  t.mock.method(console, "info", () => {});
  process.env.CRM_EMAIL_FROM = "sender@example.test";
  process.env.CRM_EMAIL_ALLOWED_RECIPIENTS = "recipient@example.test";

  assert.equal(await sendCrmEmail("blocked@example.test", subject, message), false);
  assert.equal(send.mock.callCount(), 0);
  assert.equal(await sendCrmEmail("recipient@example.test", subject, message), true);
  const { Subject, Body } = send.mock.calls[0].arguments[0].input.Content.Simple;
  assert.deepEqual(Subject, { Data: subject, Charset: "UTF-8" });
  assert.deepEqual(Body.Text, { Data: message, Charset: "UTF-8" });
  assert.equal(Body.Html.Charset, "UTF-8");
  assert.match(Body.Html.Data, /https:\/\/srca\.4-10\.is404\.net\/images\/brand\/app-icon-180\.png/);
  assert.match(Body.Html.Data, /Inquiry from &lt;Alex&gt; &amp; &quot;team&quot;/);
  assert.match(Body.Html.Data, /&lt;script&gt;alert\(1\)&lt;\/script&gt;<br><br>/);
  assert.doesNotMatch(Body.Html.Data, /<script>/);
});
