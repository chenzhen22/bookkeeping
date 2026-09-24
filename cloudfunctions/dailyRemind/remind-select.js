// 纯逻辑：每日记账提醒（可被 tests/ 直接 require 测试）

const MAX_THING = 20;

function beijingKey(ms) {
  return new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
}

// users 里还有推送额度、且今天没记账的 openid 才发提醒
function pickOpenidsToRemind(openids, recordedSet) {
  return (openids || []).filter(o => !recordedSet.has(o));
}

// 复用 sendReminder 的订阅消息模板：thing3=内容(≤20字)，name2=署名
function buildDailyData() {
  return {
    thing3: { value: '今天还没记账哦，点进来记一笔' },
    name2: { value: '薄荷账' }
  };
}

module.exports = { beijingKey, pickOpenidsToRemind, buildDailyData, MAX_THING };
