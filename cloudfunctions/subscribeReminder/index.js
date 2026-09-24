// 记录用户订阅授权：每次 wx.requestSubscribeMessage 授权成功后调用，额度 +1
// 每天定时任务（dailyRemind）发一条扣一次额度
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

const MAX_QUOTA = 30; // 累计授权额度上限，防止无限堆积

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文（请在小程序中调用）' };

  const q = await db.collection('users').where({ _openid: OPENID }).get();
  const user = q.data[0];
  if (!user) {
    await db.collection('users').add({
      data: { _openid: OPENID, nickName: '', avatarUrl: '', remindQuota: 1, remindSubAt: new Date() }
    });
    return { ok: true, remindQuota: 1 };
  }
  const quota = user.remindQuota || 0;
  if (quota >= MAX_QUOTA) return { ok: true, remindQuota: quota, capped: true };
  const next = quota + 1;
  await db.collection('users').doc(user._id)
    .update({ data: { remindQuota: next, remindSubAt: new Date() } });
  return { ok: true, remindQuota: next };
};
