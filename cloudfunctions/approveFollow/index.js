const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { _id } = event || {};
  if (!_id) return { ok: false, error: '缺少 _id' };
  let doc;
  try { doc = (await db.collection('follows').doc(_id).get()).data; }
  catch (e) { return { ok: false, error: '记录不存在' }; }
  if (!doc) return { ok: false, error: '记录不存在' };
  if (doc.targetOpenid !== OPENID) return { ok: false, error: '无权操作' };
  if (doc.status !== 'pending') return { ok: false, error: '非待处理' };
  const u = (await db.collection('users').where({ _openid: OPENID }).get()).data[0] || {};
  await db.collection('follows').doc(_id).update({
    data: { status: 'accepted', targetNickName: u.nickName || '', targetAvatar: u.avatarUrl || '' },
  });
  return { ok: true };
};
