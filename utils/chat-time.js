// utils/chat-time.js
// 会话列表每条消息时间的格式化（纯逻辑，可单测）

function pad(n) {
  return n < 10 ? '0' + n : '' + n;
}

// 将消息时间戳格式化为会话列表常见格式：
//   今天 → HH:mm；昨天 → 昨天；一周内 → 周X；更早同年 → M月D日；跨年 → YYYY年M月D日
// nowMs 仅用于测试注入固定"当前时间"，生产调用不传（默认 Date.now()）
function formatChatTime(ts, nowMs) {
  if (!ts) return '';
  const d = new Date(ts);
  const now = new Date(nowMs === undefined ? Date.now() : nowMs);
  const startOf = (x) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const DAY = 86400000;
  const days = Math.round((startOf(now) - startOf(d)) / DAY);
  if (days <= 0) return pad(d.getHours()) + ':' + pad(d.getMinutes());
  if (days === 1) return '昨天';
  if (days < 7) {
    const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
    return '周' + WEEK[d.getDay()];
  }
  if (d.getFullYear() === now.getFullYear()) {
    return (d.getMonth() + 1) + '月' + d.getDate() + '日';
  }
  return d.getFullYear() + '年' + (d.getMonth() + 1) + '月' + d.getDate() + '日';
}

// 聊天页每条消息的时间：精确到秒 HH:mm:ss
function formatClockTime(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return pad(d.getHours()) + ':' + pad(d.getMinutes()) + ':' + pad(d.getSeconds());
}

// 日期分隔条标签：YYYY-MM-DD（按本地时区）
function formatDateKey(ts) {
  if (!ts) return '';
  const d = new Date(ts);
  return d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate());
}

// 聊天页展示装饰：给每条消息补 timeLabel(精确到秒)、display(voice→[语音])、
// dateLabel + showDate(每天第一条消息上方显示日期分隔条)
function buildChatDisplay(list) {
  let lastKey = '';
  return (list || []).map(m => {
    const key = m && m.ts ? formatDateKey(m.ts) : '';
    const showDate = !!key && key !== lastKey;
    lastKey = key;
    return {
      ...m,
      timeLabel: m && m.ts ? formatClockTime(m.ts) : '',
      display: m && m.type === 'voice' ? '[语音]' : (m && m.content) || '',
      dateKey: key,
      dateLabel: showDate ? key : '',
      showDate,
    };
  });
}

// 分页：取最后 N 条（最近的消息），并返回 hasMore 标记
function paginateMessages(all, count) {
  const total = (all || []).length;
  const visible = Math.min(Math.max(0, count), total);
  return { messages: all.slice(total - visible), hasMore: visible < total };
}

module.exports = { formatChatTime, formatClockTime, formatDateKey, buildChatDisplay, paginateMessages };