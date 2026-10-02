const { formatYuan } = require('./format.js');

// 本周小结计算（纯函数）。
// curCents: 本周至今支出(分)；prevCents: 上周同期支出(分)；daysPassed: 本周已过天数(含今天)
// 返回展示用字段，dir: up(较上周多花) / down(少花) / flat(持平)
function computeWeekly(curCents, prevCents, daysPassed) {
  const cur = curCents || 0;
  const prev = prevCents || 0;
  const delta = cur - prev;
  const hasPrev = prev > 0;
  const pct = hasPrev ? Math.round((delta / prev) * 100) : null;
  const dir = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';
  const dp = Math.max(1, daysPassed || 1);
  const avg = Math.round(cur / dp);
  return {
    curLabel: formatYuan(cur),
    prevLabel: formatYuan(prev),
    deltaLabel: (delta > 0 ? '+' : delta < 0 ? '-' : '') + formatYuan(Math.abs(delta)),
    pct,
    dir,
    hasPrev,
    avgLabel: formatYuan(avg),
    daysPassed: dp
  };
}

module.exports = { computeWeekly };
