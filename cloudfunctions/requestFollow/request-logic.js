function decideRequest(existing, meOpenid, targetOpenid, targetAllowFollow = true) {
  if (!meOpenid || !targetOpenid) return { insert: false, reason: '参数缺失' };
  if (meOpenid === targetOpenid) return { insert: false, reason: '不能关注自己' };
  if (targetAllowFollow === false) return { insert: false, reason: '对方未开启被关注' };
  const active = (existing || []).find(d => d.status === 'pending' || d.status === 'accepted');
  if (active) return { insert: false, reason: active.status === 'accepted' ? '已关注' : '已请求' };
  return { insert: true };
}
module.exports = { decideRequest };
