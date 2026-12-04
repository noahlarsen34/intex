// Inquiries sharing an email keep their CRM history together. Each inquiry stores
// its own submitted details so a repeat submission or edit can't rename another.
async function findOrCreateContact(trx, details) {
  // Handles lookup.
  const lookup = () => trx("contacts").whereRaw("lower(contact_email) = ?", [details.contact_email])
    .orderBy("contact_id").first("contact_id");
  const existing = await lookup();
  if (existing) return existing.contact_id;
  const [created] = await trx("contacts").insert(details).onConflict("contact_email").ignore().returning("contact_id");
  return (created || await lookup()).contact_id;
}

const givingRanges = ["Under 500", "500–999", "1,000–4,999", "5,000–9,999", "10,000 or more", "Prefer not to say"];

module.exports = { findOrCreateContact, givingRanges };
