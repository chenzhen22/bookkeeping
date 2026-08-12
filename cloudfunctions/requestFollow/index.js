const cloud = require('wx-server-sdk');
const { decideRequest } = require('./request-logic.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { targetOpenid } = event || {};
  // 查既有（follower=me, target=target），rejected 也查出来供判断
  const q = await db.collection('follows')
    .where({ followerOpenid: OPENID, targetOpenid }).get();
  const decision = decideRequest(q.data, OPENID, targetOpenid);
  if (!decision.insert) return { ok: false, error: decision.reason };
  // 快照请求者微信昵称/头像，供被关注方显示
  const u = (await db.collection('users').where({ _openid: OPENID }).get()).data[0] || {};
  await db.collection('follows').add({
    data: {
      followerOpenid: OPENID,
      targetOpenid,
      alias: '',
      targetNickName: '',
      targetAvatar: '',
      followerNickName: u.nickName || '',
      followerAvatar: u.avatarUrl || '',
      status: 'pending',
      createdAt: db.serverDate(),
    },
  });
  return { ok: true };
};
