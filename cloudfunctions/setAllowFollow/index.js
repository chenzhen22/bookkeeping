const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文' };
  const { allow } = event || {};
  if (typeof allow !== 'boolean') return { ok: false, error: '参数缺失' };

  const u = (await db.collection('users').where({ _openid: OPENID }).get()).data[0];
  if (!u) return { ok: false, error: '用户不存在' };
  await db.collection('users').doc(u._id).update({ data: { allowFollow: allow } });

  let cancelledCount = 0;
  if (allow === false) {
    // 我作为 target：pending → rejected
    const pend = (await db.collection('follows')
      .where({ targetOpenid: OPENID, status: 'pending' }).get()).data;
    for (const d of pend) {
      await db.collection('follows').doc(d._id).update({ data: { status: 'rejected' } });
    }
    // accepted → cancelled（getBills/getStats 要求 accepted，cancelled 天然阻断）
    const acc = (await db.collection('follows')
      .where({ targetOpenid: OPENID, status: 'accepted' }).get()).data;
    for (const d of acc) {
      await db.collection('follows').doc(d._id).update({ data: { status: 'cancelled' } });
    }
    cancelledCount = pend.length + acc.length;
  }
  return { ok: true, allowFollow: allow, cancelledCount };
};
