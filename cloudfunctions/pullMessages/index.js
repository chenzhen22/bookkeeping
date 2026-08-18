// cloudfunctions/pullMessages/index.js
const cloud = require('wx-server-sdk');
const { isMutual } = require('./mutual.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { peer } = event || {};
  if (!peer) return { ok: false, error: '缺少 peer' };
  if (peer === OPENID) return { ok: false, error: '非法 peer' };

  // 校验相互关注
  const outgoing = (await db.collection('follows')
    .where({ followerOpenid: OPENID, targetOpenid: peer, status: 'accepted' }).get()).data;
  const incoming = (await db.collection('follows')
    .where({ followerOpenid: peer, targetOpenid: OPENID, status: 'accepted' }).get()).data;
  if (!isMutual(outgoing, incoming, OPENID).length) return { ok: false, error: '非相互关注' };

  const res = await db.collection('messages')
    .where({ receiverOpenid: OPENID, senderOpenid: peer })
    .orderBy('sentAt', 'asc')
    .limit(200)
    .get();

  const messages = res.data.map(m => ({
    id: m._id, type: m.type, content: m.content || '',
    voiceFileID: m.voiceFileID || '', duration: m.duration || 0,
    ts: m.sentAt ? new Date(m.sentAt).getTime() : Date.now(),
  }));

  // 投递完成：删除云端记录
  await Promise.all(res.data.map(m => db.collection('messages').doc(m._id).remove()));

  return { ok: true, messages };
};
