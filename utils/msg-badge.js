// utils/msg-badge.js
// 未读消息 → tabBar 角标文案的纯逻辑（可单测），以及刷新角标的 wx 胶水

const { listChats } = require('./db.js');

// tabBar 中「消息」所在的索引（账单/统计/我的/消息 → 3）
const MSG_TAB_INDEX = 3;

// 由 listChats() 返回的会话数组，汇总未读数，返回 tabBar 角标文案：
//   - 无未读返回 null（调用方据此 removeTabBarBadge）
//   - 超过 99 显示 '99+'
function badgeTextForUnread(chats) {
  const total = (chats || []).reduce((s, c) => s + (Number(c && c.unread) || 0), 0);
  if (total <= 0) return null;
  if (total > 99) return '99+';
  return String(total);
}

// 拉取会话列表 → 在「消息」tab 上显示未读角标；无未读则移除。
// 失败静默：角标是锦上添花，不应影响主流程。
async function refreshMsgBadge() {
  try {
    const r = await listChats();
    if (!r || !r.ok) return;
    const text = badgeTextForUnread(r.chats || []);
    if (text) wx.setTabBarBadge({ index: MSG_TAB_INDEX, text });
    else wx.removeTabBarBadge({ index: MSG_TAB_INDEX });
  } catch (e) { /* 静默 */ }
}

module.exports = { badgeTextForUnread, refreshMsgBadge };
