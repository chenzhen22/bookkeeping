const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文' };

  const incoming = (await db.collection('follows')
    .where({ targetOpenid: OPENID, status: 'pending' })
    .orderBy('createdAt', 'desc').get()).data;

  const following = (await db.collection('follows')
    .where({ followerOpenid: OPENID, status: 'accepted' })
    .orderBy('createdAt', 'desc').get()).data;

  // 入站请求优先用快照，旧记录无快照则回退查 users
  const missIds = [...new Set(incoming.filter(d => !d.followerNickName).map(d => d.followerOpenid))];
  const userMap = {};
  if (missIds.length) {
    const us = (await db.collection('users').where({ _openid: _.in(missIds) }).get()).data;
    us.forEach(u => { userMap[u._openid] = u; });
  }
  return {
    ok: true,
    incoming: incoming.map(d => ({
      _id: d._id, followerOpenid: d.followerOpenid, createdAt: d.createdAt,
      fromUser: {
        nickName: d.followerNickName || (userMap[d.followerOpenid] || {}).nickName || '薄荷账用户',
        avatarUrl: d.followerAvatar || (userMap[d.followerOpenid] || {}).avatarUrl || '',
      },
    })),
    following,
  };
};
