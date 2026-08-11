const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const BUILTIN_CATEGORIES = [
  { key: 'food', name: '餐饮', icon: '🍜', order: 1, isBuiltin: true },
  { key: 'transport', name: '交通', icon: '🚌', order: 2, isBuiltin: true },
  { key: 'shop', name: '购物', icon: '🛒', order: 3, isBuiltin: true },
  { key: 'house', name: '住房', icon: '🏠', order: 4, isBuiltin: true },
  { key: 'fun', name: '娱乐', icon: '🎮', order: 5, isBuiltin: true },
  { key: 'medical', name: '医疗', icon: '💊', order: 6, isBuiltin: true },
  { key: 'study', name: '学习', icon: '📚', order: 7, isBuiltin: true },
  { key: 'other', name: '其他', icon: '📝', order: 8, isBuiltin: true },
];

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) {
    return { ok: false, error: '无用户上下文（请在小程序中调用，而非云测试控制台）' };
  }
  const userQ = await db.collection('users').where({ _openid: OPENID }).get();
  let user = userQ.data[0] || null;
  if (!user) {
    const addRes = await db.collection('users').add({ data: { _openid: OPENID, nickName: '', avatarUrl: '' } });
    user = { _id: addRes._id, _openid: OPENID, nickName: '', avatarUrl: '' };
  }
  const catCount = await db.collection('categories').where({ _openid: OPENID }).count();
  if (catCount.total === 0) {
    for (const c of BUILTIN_CATEGORIES) {
      await db.collection('categories').add({ data: { ...c, _openid: OPENID } });
    }
  }
  // patch 更新（来自 mine 页头像/昵称）
  if (event && event.patch && typeof event.patch === 'object') {
    const patch = {};
    if (typeof event.patch.nickName === 'string') patch.nickName = event.patch.nickName;
    if (typeof event.patch.avatarUrl === 'string') patch.avatarUrl = event.patch.avatarUrl;
    if (Object.keys(patch).length) {
      await db.collection('users').doc(user._id).update({ data: patch });
      user = { ...user, ...patch };
    }
  }
  return { openid: OPENID, user };
};
