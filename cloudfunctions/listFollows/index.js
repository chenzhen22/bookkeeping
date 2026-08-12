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

  // 补请求者昵称/头像
  const ids = [...new Set(incoming.map(d => d.followerOpenid))];
  const userMap = {};
  if (ids.length) {
    const us = (await db.collection('users').where({ _openid: _.in(ids) }).get()).data;
    us.forEach(u => { userMap[u._openid] = u; });
  }
  return {
    ok: true,
    incoming: incoming.map(d => ({
      _id: d._id, followerOpenid: d.followerOpenid, createdAt: d.createdAt,
      fromUser: {
        nickName: (userMap[d.followerOpenid] || {}).nickName || '薄荷账用户',
        avatarUrl: (userMap[d.followerOpenid] || {}).avatarUrl || '',
      },
    })),
    following,
  };
};
