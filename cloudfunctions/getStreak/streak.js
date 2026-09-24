// 纯逻辑：连续记账天数计算（可被 tests/ 直接 require 测试）

// 北京时间日期键 'YYYY-MM-DD'（云函数跑在 UTC，用户按本地日期记账，统一按 UTC+8 归日）
function dateKeyUTC8(ms) {
  return new Date(ms + 8 * 3600000).toISOString().slice(0, 10);
}

function prevKey(key) {
  const parts = (key || '').split('-').map(Number);
  const t = new Date(Date.UTC(parts[0], parts[1] - 1, parts[2]) - 86400000);
  return t.toISOString().slice(0, 10);
}

// dateKeys: 记账过的日期键集合（去重）；todayKey: 今天
// 规则：从今天往回连续计数；今天还没记不打断（从昨天继续数），断档即停
function computeStreak(dateKeys, todayKey) {
  const set = new Set(dateKeys || []);
  if (!set.size) return 0;
  let cur = todayKey;
  if (!set.has(cur)) cur = prevKey(cur);
  let n = 0;
  while (set.has(cur)) { n++; cur = prevKey(cur); }
  return n;
}

module.exports = { dateKeyUTC8, prevKey, computeStreak };
