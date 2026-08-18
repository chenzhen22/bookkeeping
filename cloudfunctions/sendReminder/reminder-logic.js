// cloudfunctions/sendReminder/reminder-logic.js
const MAX_THING = 20;
const DEFAULT_TEXT = '你收到一条新消息';

function truncateContent(raw, max) {
  const m = max == null ? MAX_THING : max;
  let s = (raw == null ? '' : raw).toString();
  if (s.length > m) s = s.slice(0, m);
  return s;
}

function buildReminderData(content) {
  const value = (content || '').toString().trim() ? truncateContent(content, MAX_THING) : DEFAULT_TEXT;
  return { thing: { value } };
}
module.exports = { buildReminderData, truncateContent };
