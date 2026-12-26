const escapeHtml = (text) => text.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);

/** Replaces {{company}}, {{city}}, {{position}} and {{sender}}. Unknown names are left as written. */
function fill(text, company, user) {
  const values = {
    company: company.name,
    city: company.city || "your city",
    position: company.position || "software developer",
    sender: user.senderName || user.email,
  };
  return text.replace(/\{\{\s*(\w+)\s*\}\}/g, (match, key) => values[key] ?? match);
}

function buildMessage({ campaign, company, user, message, publicUrl }) {
  const optOut = `${publicUrl}/api/t/unsubscribe/${message.token}`;
  const body = fill(campaign.body, company, user);
  return {
    from: { name: user.senderName || user.email, address: user.email },
    to: company.email,
    subject: fill(campaign.subject, company, user).replace(/[\r\n]+/g, " "),
    text: `${body}\n\nPrefer not to hear from me again? ${optOut}`,
    html:
      `<div style="white-space:pre-wrap;font-family:sans-serif">${escapeHtml(body)}</div>` +
      `<p style="font-family:sans-serif;font-size:12px"><a href="${optOut}">Do not contact me again</a></p>` +
      `<img src="${publicUrl}/api/t/open/${message.token}" width="1" height="1" alt="">`,
    headers: { "List-Unsubscribe": `<${optOut}>` },
    attachments: user.resume?.data ? [{ filename: user.resume.filename, content: Buffer.from(user.resume.data) }] : [],
  };
}

module.exports = { fill, buildMessage, escapeHtml };
