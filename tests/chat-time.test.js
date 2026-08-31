const test = require('node:test');
const assert = require('node:assert');
const { formatChatTime, formatClockTime } = require('../utils/chat-time.js');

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