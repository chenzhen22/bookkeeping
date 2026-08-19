const test = require('node:test');
const assert = require('node:assert');
const { buildReminderData, truncateContent } = require('../cloudfunctions/sendReminder/reminder-logic.js');

test('truncateContent 短文本原样', () => {
  assert.strictEqual(truncateContent('你好', 20), '你好');
});

test('truncateContent 超长截断', () => {
  const long = '一二三四五六七八九十一二三四五六七八九十1234567890';
  assert.strictEqual(truncateContent(long, 20).length, 20);
});

test('buildReminderData 返回 thing3 + name2', () => {
  const d = buildReminderData('记得记账', '小明');
  assert.strictEqual(d.thing3.value, '记得记账');
  assert.strictEqual(d.name2.value, '小明');
});

test('buildReminderData thing3 超长截断到20', () => {
  const long = '一二三四五六七八九十一二三四五六七八九十1234567890';
  const d = buildReminderData(long, '小明');
  assert.strictEqual(d.thing3.value.length, 20);
});

test('buildReminderData 空内容回退默认文案', () => {
  const d = buildReminderData('', '小明');
  assert.strictEqual(d.thing3.value, '你收到一条新消息');
});

test('buildReminderData 空留言者回退默认', () => {
  const d = buildReminderData('hi', '');
  assert.strictEqual(d.name2.value, '微信用户');
});
