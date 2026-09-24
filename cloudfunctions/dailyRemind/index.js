// 每日记账提醒：定时触发器每天 20:00（北京时间）运行
// 对「有推送额度且今天还没记账」的用户发送订阅消息，发送后扣减额度（一次授权只能推一条）
const cloud = require('wx-server-sdk');
const { beijingKey, pickOpenidsToRemind, buildDailyData } = require('./remind-select.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

// 与 sendReminder、constants/subscribe.js 保持一致（客户端/服务端不能共享模块）
const REMINDER_TEMPLATE_ID = 'FnxGv4vxREdYQgnXvr5AXLTC32c_2vsBpAOQAJoEgdc';
const USER_BATCH = 100;
const BILL_BATCH = 1000;

async function fetchAll(query, batch) {
  const out = [];
  let skip = 0;
  for (;;) {
    const res = await query.skip(skip).limit(batch).get();
    out.push(...res.data);
    if (res.data.length < batch) break;
    skip += batch;
  }
  return out;
}

exports.main = async () => {
  const users = await fetchAll(
    db.collection('users').where({ remindQuota: _.gt(0) }), USER_BATCH);
  if (!users.length) return { ok: true, candidates: 0, sent: 0 };

  // 取近 3 天账单按北京时间日期键判断「今天是否已记」，规避 UTC 归日边界
  const start = new Date(Date.now() - 2 * 86400000);
  const bills = await fetchAll(
    db.collection('bills').where({ date: _.gte(start) }).field({ _openid: true, date: true }), BILL_BATCH);
  const todayKey = beijingKey(Date.now());
  const recorded = new Set(
    bills.filter(b => beijingKey(new Date(b.date).getTime()) === todayKey).map(b => b._openid));

  const targets = pickOpenidsToRemind(users.map(u => u._openid), recorded);
  let sent = 0;
  const failed = [];
  for (const openid of targets) {
    try {
      await cloud.openapi.subscribeMessage.send({
        touser: openid,
        templateId: REMINDER_TEMPLATE_ID,
        page: 'pages/bills/bills',
        data: buildDailyData()
      });
      sent++;
    } catch (e) {
      failed.push({ errCode: e && e.errCode, errMsg: e && e.errMsg });
    }
    // 无论成败都扣额度：订阅消息一次授权仅允许一条，43101（用户拒收/无订阅）也一并清掉
    await db.collection('users')
      .where({ _openid: openid, remindQuota: _.gt(0) })
      .update({ data: { remindQuota: _.inc(-1) } });
  }
  return { ok: true, candidates: targets.length, sent, failedCount: failed.length, failed };
};
