const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { start, end, targetOpenid } = event;
  if (!start || !end) return { ok: false, error: '缺少时间范围' };

  let viewOpenid = OPENID;
  if (targetOpenid && targetOpenid !== OPENID) {
    const f = await db.collection('follows')
      .where({ followerOpenid: OPENID, targetOpenid, status: 'accepted' }).get();
    if (!f.data.length) return { ok: false, error: '未关注或未通过' };
    viewOpenid = targetOpenid;
  }

  // 区间由调用端按本地时区算好传入，避免云函数 UTC 偏移导致日统计落空
  const res = await db.collection('bills')
    .where({ _openid: viewOpenid, date: _.gte(new Date(start)).and(_.lte(new Date(end))) })
    .orderBy('date', 'asc')
    .limit(500)
    .get();
  const bills = res.data;

  // 总额 + 分类汇总（与时区无关）
  let total = 0;
  const catMap = {};
  for (const b of bills) {
    total += b.amount;
    catMap[b.category] = (catMap[b.category] || 0) + b.amount;
  }
  const byCategory = Object.entries(catMap)
    .map(([category, amount]) => ({ category, amount }))
    .sort((a, b) => b.amount - a.amount);

  // 返回原始账单，趋势由调用端按本地时区分桶
  return { ok: true, total, count: bills.length, byCategory, bills };
};
