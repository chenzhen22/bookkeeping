const test = require('node:test');
const assert = require('node:assert');
const { formatChatTime, formatClockTime, formatDateKey, buildChatDisplay, paginateMessages } = require('../utils/chat-time.js');

// 固定 now = 2026-08-11 15:00（周二），保证测试确定性；生产调用不传 now
const NOW = new Date(2026, 7, 11, 15, 0).getTime();

test('formatChatTime 今天显示 HH:mm', () => {
  const ts = new Date(2026, 7, 11, 9, 5).getTime();
  assert.strictEqual(formatChatTime(ts, NOW), '09:05');
});

test('formatChatTime 昨天显示 昨天', () => {
  const ts = new Date(2026, 7, 10, 22, 30).getTime();
  assert.strictEqual(formatChatTime(ts, NOW), '昨天');
});

test('formatChatTime 一周内显示 周X', () => {
  const d = new Date(2026, 7, 5); // 距 now 6 天
  const WEEK = ['日', '一', '二', '三', '四', '五', '六'];
  const expect = '周' + WEEK[d.getDay()];
  assert.strictEqual(formatChatTime(d.getTime(), NOW), expect);
});

test('formatChatTime 更早同年显示 M月D日', () => {
  const ts = new Date(2026, 6, 20).getTime();
  assert.strictEqual(formatChatTime(ts, NOW), '7月20日');
});

test('formatChatTime 跨年显示 YYYY年M月D日', () => {
  const ts = new Date(2025, 11, 30).getTime();
  assert.strictEqual(formatChatTime(ts, NOW), '2025年12月30日');
});

test('formatChatTime 无效 ts 返回空串', () => {
  assert.strictEqual(formatChatTime(0, NOW), '');
  assert.strictEqual(formatChatTime(null, NOW), '');
});

test('formatClockTime 精确到秒 HH:mm:ss', () => {
  assert.strictEqual(formatClockTime(new Date(2026, 7, 11, 9, 5, 7).getTime()), '09:05:07');
  assert.strictEqual(formatClockTime(new Date(2026, 7, 11, 23, 59, 59).getTime()), '23:59:59');
});

test('formatClockTime 无效 ts 返回空串', () => {
  assert.strictEqual(formatClockTime(0), '');
  assert.strictEqual(formatClockTime(null), '');
});

test('formatDateKey 输出 YYYY-MM-DD', () => {
  assert.strictEqual(formatDateKey(new Date(2026, 7, 21, 9, 0).getTime()), '2026-08-21');
  assert.strictEqual(formatDateKey(new Date(2026, 0, 5, 23, 59).getTime()), '2026-01-05');
});

test('buildChatDisplay 按日打 showDate 标记：每天第一条显示日期', () => {
  const list = [
    { id: 'a', ts: new Date(2026, 7, 21, 9, 0).getTime(), type: 'text', content: '早' },
    { id: 'b', ts: new Date(2026, 7, 21, 10, 0).getTime(), type: 'text', content: '中' },
    { id: 'c', ts: new Date(2026, 7, 22, 9, 0).getTime(), type: 'text', content: '次日' },
  ];
  const out = buildChatDisplay(list);
  assert.strictEqual(out.length, 3);
  assert.strictEqual(out[0].showDate, true);
  assert.strictEqual(out[0].dateLabel, '2026-08-21');
  assert.strictEqual(out[1].showDate, false);
  assert.strictEqual(out[1].dateLabel, '');
  assert.strictEqual(out[2].showDate, true);
  assert.strictEqual(out[2].dateLabel, '2026-08-22');
});

test('buildChatDisplay 补 timeLabel 与 voice 兜底', () => {
  const out = buildChatDisplay([
    { id: 'a', ts: new Date(2026, 7, 21, 9, 5, 7).getTime(), type: 'text', content: 'hi' },
    { id: 'b', ts: 0, type: 'voice', voiceFileID: 'cloud://x' },
  ]);
  assert.strictEqual(out[0].timeLabel, '09:05:07');
  assert.strictEqual(out[0].display, 'hi');
  assert.strictEqual(out[1].timeLabel, '');
  assert.strictEqual(out[1].display, '[语音]');
  assert.strictEqual(out[1].showDate, false);
});

test('buildChatDisplay 空列表返回空数组', () => {
  assert.deepStrictEqual(buildChatDisplay([]), []);
});

test('paginateMessages 取最后 N 条并标记 hasMore', () => {
  const all = Array.from({ length: 30 }, (_, i) => ({ id: 'm' + i, ts: i, type: 'text', content: 'x' }));
  const p = paginateMessages(all, 15);
  assert.strictEqual(p.messages.length, 15);
  assert.strictEqual(p.messages[0].id, 'm15');
  assert.strictEqual(p.messages[14].id, 'm29');
  assert.strictEqual(p.hasMore, true);
  // 再取 15 → 全部 30，无更多
  const p2 = paginateMessages(all, 30);
  assert.strictEqual(p2.messages.length, 30);
  assert.strictEqual(p2.hasMore, false);
});

test('paginateMessages 数量不足时返回全部', () => {
  const all = [{ id: 'a' }, { id: 'b' }];
  const p = paginateMessages(all, 15);
  assert.strictEqual(p.messages.length, 2);
  assert.strictEqual(p.hasMore, false);
});