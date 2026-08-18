// cloudfunctions/listChats/mutual.js
// 相互关注判定：我关注对方且对方关注我，双方均 accepted。
function isMutual(outgoing, incoming, meOpenid) {
  const out = (outgoing || [])
    .filter(d => d.status === 'accepted' && d.followerOpenid === meOpenid)
    .map(d => d.targetOpenid);
  const inSet = new Set((incoming || [])
    .filter(d => d.status === 'accepted' && d.targetOpenid === meOpenid)
    .map(d => d.followerOpenid));
  return out.filter(peer => inSet.has(peer));
}
module.exports = { isMutual };
