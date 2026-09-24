const cloud = require('wx-server-sdk');
const { dateKeyUTC8, computeStreak } = require('./streak.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

const DAYS = 200;   // 连击统计窗口；超过 200 天的连击会被截断（注释说明，暂可接受）
const LIMIT = 1000;

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文（请在小程序中调用）' };

  const start = new Date(Date.now() - DAYS * 86400000);
  const res = await db.collection('bills')
    .where({ _openid: OPENID, date: _.gte(start) })
    .field({ date: true })
    .limit(LIMIT).get();
  const keys = [...new Set(res.data.map(b => dateKeyUTC8(new Date(b.date).getTime())))];

  const todayKey = dateKeyUTC8(Date.now());
  const streak = computeStreak(keys, todayKey);

  const uq = await db.collection('users').where({ _openid: OPENID }).get();
  const user = uq.data[0] || {};

  return {
    ok: true,
    streak,
    recordedToday: keys.includes(todayKey),
    remindQuota: user.remindQuota || 0
  };
};
