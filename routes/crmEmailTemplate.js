const siteUrl = "https://srca.4-10.is404.net";
const logoUrl = `${siteUrl}/images/brand/app-icon-180.png`;
const brandName = "Solomon Rise &amp; Care Association";
const entities = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
// Handles escape html.
function escapeHtml(text) {
  return String(text).replace(/[&<>"']/g, character => entities[character]);
}
// Renders crm email.
function renderCrmEmail(subject, message) {
  const title = escapeHtml(subject);
  const body = escapeHtml(message).replace(/\r\n?|\n/g, "<br>");
  // A fluid single column and inline styles also work in clients that strip CSS.
  return `<!doctype html>
<html lang="en">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${title}</title></head>
<body style="margin:0;padding:0;background-color:#f7f5ed;color:#263238;font-family:Arial,Helvetica,sans-serif;">
  <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background-color:#f7f5ed;">
    <tr><td align="center" style="padding:24px 12px;">
      <!--[if mso]><table role="presentation" width="600" align="center"><tr><td><![endif]-->
      <table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="width:100%;max-width:600px;background-color:#ffffff;border:1px solid #dce2df;">
        <tr><td style="padding:16px 20px;background-color:#263238;border-bottom:4px solid #195c78;">
          <table role="presentation" cellspacing="0" cellpadding="0">
            <tr>
              <td width="52" valign="middle"><img src="${logoUrl}" width="52" height="52" alt="SRCA logo" style="display:block;border:0;color:#ffffff;font-size:12px;"></td>
              <td valign="middle" style="padding-left:12px;color:#ffffff;font-family:Georgia,serif;font-size:19px;line-height:1.3;">${brandName}</td>
            </tr>
          </table>
        </td></tr>
        <tr><td style="padding:24px 20px;">
          <h1 style="margin:0 0 14px;color:#195c78;font-family:Georgia,serif;font-size:24px;line-height:1.25;overflow-wrap:anywhere;">${title}</h1>
          <div style="color:#263238;font-size:16px;line-height:1.6;white-space:pre-wrap;overflow-wrap:anywhere;">${body}</div>
        </td></tr>
        <tr><td style="padding:16px 20px;border-top:1px solid #dce2df;background-color:#f7f5ed;color:#526168;font-size:13px;line-height:1.5;">
          ${brandName}<br>
          <a href="${siteUrl}/" style="color:#195c78;text-decoration:underline;">Visit the SRCA website</a>
        </td></tr>
      </table>
      <!--[if mso]></td></tr></table><![endif]-->
    </td></tr>
  </table>
</body>
</html>`;
}

module.exports = { renderCrmEmail };
