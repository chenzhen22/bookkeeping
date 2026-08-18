// cloudfunctions/sendMessage/index.js
const cloud = require('wx-server-sdk');
const { validateMessage } = require('./message-validate.js');
const { isMutual } = require('./mutual.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const v = validateMessage(event);
  if (!v.ok) return { ok: false, error: v.error };
  const { peer, type, content, voiceFileID, duration } = v.data;
  if (peer === OPENID) return { ok: false, error: '不能给自己发消息' };

  // 校验相互关注
  const outgoing = (await db.collection('follows')
    .where({ followerOpenid: OPENID, targetOpenid: peer, status: 'accepted' }).get()).data;
  const incoming = (await db.collection('follows')
    .where({ followerOpenid: peer, targetOpenid: OPENID, status: 'accepted' }).get()).data;
  if (!isMutual(outgoing, incoming, OPENID).length) return { ok: false, error: '非相互关注' };

  const data = { senderOpenid: OPENID, receiverOpenid: peer, type, sentAt: db.serverDate() };
  if (type === 'voice') { data.voiceFileID = voiceFileID; data.duration = duration; data.content = ''; }
  else { data.content = content; data.voiceFileID = ''; data.duration = 0; }

  await db.collection('messages').add({ data });
  return { ok: true };
};
