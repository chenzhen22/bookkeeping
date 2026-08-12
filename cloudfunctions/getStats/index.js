const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

function rangeFor(range, date) {
  const d = new Date(date);
  if (range === 'day') {
    const start = new Date(d); start.setHours(0, 0, 0, 0);
    const end = new Date(d); end.setHours(23, 59, 59, 999);
    return { start, end };
  }
  if (range === 'month') {
    const start = new Date(d.getFullYear(), d.getMonth(), 1, 0, 0, 0, 0);
    const end = new Date(d.getFullYear(), d.getMonth() + 1, 0, 23, 59, 59, 999);
    return { start, end };
  }
  // year
  const start = new Date(d.getFullYear(), 0, 1, 0, 0, 0, 0);
  const end = new Date(d.getFullYear(), 11, 31, 23, 59, 59, 999);
  return { start, end };
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { range = 'month', date, targetOpenid } = event;
  if (!date) return { ok: false, error: '缺少 date' };

  let viewOpenid = OPENID;
  if (targetOpenid && targetOpenid !== OPENID) {
    const f = await db.collection('follows')
      .where({ followerOpenid: OPENID, targetOpenid, status: 'accepted' }).get();
    if (!f.data.length) return { ok: false, error: '未关注或未通过' };
    viewOpenid = targetOpenid;
  }

  const { start, end } = rangeFor(range, new Date(date));

  // 拉范围内全部账单（个人数据量小，500 上限足够）
  const res = await db.collection('bills')
    .where({ _openid: viewOpenid, date: _.gte(start).and(_.lte(end)) })
    .orderBy('date', 'asc')
    .limit(500)
    .get();
  const bills = res.data;

  // 总额 + 分类汇总
  let total = 0;
  const catMap = {};
  for (const b of bills) {
    total += b.amount;
    catMap[b.category] = (catMap[b.category] || 0) + b.amount;
  }
  const byCategory = Object.entries(catMap)
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  // 趋势
  let trend;
  if (range === 'day') {
    trend = bills.map(b => ({ label: b.note || b.category, amount: b.amount }));
  } else if (range === 'month') {
    const days = new Date(start.getFullYear(), start.getMonth() + 1, 0).getDate();
    const arr = Array.from({ length: days }, (_, i) => ({ label: String(i + 1), amount: 0 }));
    for (const b of bills) {
      const day = new Date(b.date).getDate();
      arr[day - 1].amount += b.amount;
    }
    trend = arr;
  } else {
    const arr = Array.from({ length: 12 }, (_, i) => ({ label: (i + 1) + '月', amount: 0 }));
    for (const b of bills) {
      const m = new Date(b.date).getMonth();
      arr[m].amount += b.amount;
    }
    trend = arr;
  }

  return { ok: true, total, count: bills.length, byCategory, trend };
};
