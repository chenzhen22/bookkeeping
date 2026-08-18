// cloudfunctions/listChats/index.js
const cloud = require('wx-server-sdk');
const { isMutual } = require('./mutual.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文' };

  // 我关注且 accepted
  const outgoing = (await db.collection('follows')
    .where({ followerOpenid: OPENID, status: 'accepted' }).get()).data;
  // 关注我且 accepted
  const incoming = (await db.collection('follows')
    .where({ targetOpenid: OPENID, status: 'accepted' }).get()).data;

  const peers = isMutual(outgoing, incoming, OPENID);
  if (!peers.length) return { ok: true, chats: [] };

  // 昵称/头像：先取 incoming 快照（followerNickName/followerAvatar），缺失查 users
  const missIds = [];
  const snapMap = {};
  incoming.forEach(d => {
    if (peers.includes(d.followerOpenid)) {
      snapMap[d.followerOpenid] = { nickName: d.followerNickName, avatarUrl: d.followerAvatar };
      if (!d.followerNickName) missIds.push(d.followerOpenid);
    }
  });
  if (missIds.length) {
    const us = (await db.collection('users').where({ _openid: _.in(missIds) }).get()).data;
    us.forEach(u => { snapMap[u._openid] = { nickName: u.nickName || '微信用户', avatarUrl: u.avatarUrl || '' }; });
  }

  // 未读：messages 中 receiverOpenid=我 && senderOpenid=peer 的未投递数
  const unreadQ = await db.collection('messages')
    .where({ receiverOpenid: OPENID, senderOpenid: _.in(peers) })
    .get();
  const unreadMap = {};
  (unreadQ.data || []).forEach(m => { unreadMap[m.senderOpenid] = (unreadMap[m.senderOpenid] || 0) + 1; });

  const chats = peers.map(p => ({
    peerOpenid: p,
    nickName: (snapMap[p] && snapMap[p].nickName) || '微信用户',
    avatarUrl: (snapMap[p] && snapMap[p].avatarUrl) || '',
    unread: unreadMap[p] || 0,
  }));
  return { ok: true, chats };
};
