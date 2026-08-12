const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { _id, alias } = event || {};
  if (!_id) return { ok: false, error: '缺少 _id' };
  let doc;
  try { doc = (await db.collection('follows').doc(_id).get()).data; }
  catch (e) { return { ok: false, error: '记录不存在' }; }
  if (!doc) return { ok: false, error: '记录不存在' };
  if (doc.followerOpenid !== OPENID) return { ok: false, error: '无权操作' };
  if (doc.status !== 'accepted') return { ok: false, error: '未通过关注' };
  await db.collection('follows').doc(_id).update({ data: { alias: (alias || '').toString().slice(0, 30) } });
  return { ok: true };
};
