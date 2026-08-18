const test = require('node:test');
const assert = require('node:assert');
const { validateMessage } = require('../cloudfunctions/sendMessage/message-validate.js');

test('text 合法', () => {
  const r = validateMessage({ peer: 'p', type: 'text', content: 'hi' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.content, 'hi');
});

test('emoji 合法', () => {
  const r = validateMessage({ peer: 'p', type: 'emoji', content: '😀' });
  assert.strictEqual(r.ok, true);
});

test('voice 合法', () => {
  const r = validateMessage({ peer: 'p', type: 'voice', voiceFileID: 'cloud://x', duration: 5 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.voiceFileID, 'cloud://x');
});

test('缺 peer', () => {
  const r = validateMessage({ type: 'text', content: 'hi' });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /peer/);
});

test('非法 type', () => {
  const r = validateMessage({ peer: 'p', type: 'img', content: 'x' });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /type/);
});

test('text 内容超长截断为 ok', () => {
  const long = 'a'.repeat(1001);
  const r = validateMessage({ peer: 'p', type: 'text', content: long });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.content.length, 1000);
});

test('text 空内容不通过', () => {
  const r = validateMessage({ peer: 'p', type: 'text', content: '' });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /内容/);
});

test('voice 缺 fileID 不通过', () => {
  const r = validateMessage({ peer: 'p', type: 'voice', duration: 5 });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /voice/);
});

test('voice duration 超限不通过', () => {
  const r = validateMessage({ peer: 'p', type: 'voice', voiceFileID: 'cloud://x', duration: 61 });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /时长/);
});
