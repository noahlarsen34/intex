const day = new Intl.DateTimeFormat("en-CA", {
  timeZone: "Pacific/Guadalcanal", year: "numeric", month: "2-digit", day: "2-digit"
});
const inactiveStatuses = ["Closed", "Partner/Donor"];
// Handles response due.
function responseDue(submittedAt, businessDays) {
  const date = new Date(day.format(new Date(submittedAt)) + "T00:00:00Z");
  for (let weekdays = 0; weekdays < businessDays;) {
    date.setUTCDate(date.getUTCDate() + 1);
    if (date.getUTCDay() !== 0 && date.getUTCDay() !== 6) weekdays++;
  }
  return date.toISOString().slice(0, 10);
}
// Determines whether response overdue.
function isResponseOverdue(row, businessDays, today) {
  return !row.first_response_at && !inactiveStatuses.includes(row.inquiry_status)
    && responseDue(row.submitted_at, businessDays) < today;
}

module.exports = { day, inactiveStatuses, isResponseOverdue };
