const cloud = require('wx-server-sdk');
const { buildSearchWhere } = require('./search-query.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

// 账单搜索：支持 备注关键词（正则，忽略大小写）/ 分类 / 金额区间（分）/ 日期区间
exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文' };

  let viewOpenid = OPENID;
  const { targetOpenid, keyword, category, min, max, start, end } = event;
  if (targetOpenid && targetOpenid !== OPENID) {
    const f = await db.collection('follows')
      .where({ followerOpenid: OPENID, targetOpenid, status: 'accepted' }).get();
    if (!f.data.length) return { ok: false, error: '未关注或未通过' };
    viewOpenid = targetOpenid;
  }

  const where = buildSearchWhere(
    { keyword, category, min, max, start, end },
    viewOpenid, _, db.RegExp
  );

  const res = await db.collection('bills')
    .where(where)
    .orderBy('date', 'desc')
    .limit(200)
    .get();
  return { ok: true, bills: res.data };
};
