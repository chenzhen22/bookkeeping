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

  const res = await db.collection('bills')
    .where({ _openid: viewOpenid, date: _.gte(new Date(start)).and(_.lte(new Date(end))) })
    .orderBy('date', 'desc')
    .limit(500)
    .get();
  return { ok: true, bills: res.data };
};
