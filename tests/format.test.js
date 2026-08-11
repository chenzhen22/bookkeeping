const test = require('node:test');
const assert = require('node:assert');
const { formatYuan, parseToCents, formatMonthLabel } = require('../utils/format.js');

test('formatYuan 把分转成两位小数元', () => {
  assert.strictEqual(formatYuan(2850), '28.50');
  assert.strictEqual(formatYuan(0), '0.00');
  assert.strictEqual(formatYuan(5), '0.05');
});

test('parseToCents 把输入串转分，非法返回 0', () => {
  assert.strictEqual(parseToCents('28.5'), 2850);
  assert.strictEqual(parseToCents('28'), 2800);
  assert.strictEqual(parseToCents('28.55'), 2855);
  assert.strictEqual(parseToCents(''), 0);
  assert.strictEqual(parseToCents('abc'), 0);
  assert.strictEqual(parseToCents('28.555'), 0); // 超过2位小数
});

test('formatMonthLabel 输出 "2026年8月"', () => {
  assert.strictEqual(formatMonthLabel(new Date('2026-08-11')), '2026年8月');
});
