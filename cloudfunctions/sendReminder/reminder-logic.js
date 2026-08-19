// cloudfunctions/sendReminder/reminder-logic.js
const MAX_THING = 20;
const DEFAULT_TEXT = '你收到一条新消息';
const DEFAULT_NAME = '微信用户';

function truncateContent(raw, max) {
  const m = max == null ? MAX_THING : max;
  let s = (raw == null ? '' : raw).toString();
  if (s.length > m) s = s.slice(0, m);
  return s;
}

// 模板字段：thing3=留言内容，name2=留言者
function buildReminderData(content, senderNick) {
  const c = (content || '').toString().trim() ? truncateContent(content, MAX_THING) : DEFAULT_TEXT;
  const n = (senderNick || '').toString().trim() || DEFAULT_NAME;
  return {
    thing3: { value: c },
    name2: { value: truncateContent(n, MAX_THING) },
  };
}
module.exports = { buildReminderData, truncateContent };
