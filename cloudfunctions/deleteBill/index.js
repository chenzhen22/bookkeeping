const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { _id } = event;
  if (!_id) return { ok: false, error: '缺少 _id' };
  // 校验归属：只能删自己的账单
  const q = await db.collection('bills').where({ _id, _openid: OPENID }).get();
  if (!q.data.length) return { ok: false, error: '账单不存在或无权操作' };
  await db.collection('bills').doc(_id).remove();
  return { ok: true, removed: 1 };
};
