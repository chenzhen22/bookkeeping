const test = require('node:test');
const assert = require('node:assert');
const { appendMessage, deleteMessage, clearConversation, lastPreview, MAX_PER_CHAT } = require('../utils/chat-store.js');

test('appendMessage 追加并保留 id', () => {
  const list = appendMessage([], { id: '1', dir: 'out', type: 'text', content: 'hi', ts: 1 });
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].id, '1');
});

test('appendMessage FIFO 超过上限裁剪', () => {
  let list = [];
  for (let i = 0; i < MAX_PER_CHAT + 5; i++) list = appendMessage(list, { id: String(i), dir: 'out', type: 'text', content: 'x', ts: i });
  assert.strictEqual(list.length, MAX_PER_CHAT);
  assert.strictEqual(list[0].id, '5'); // 前5条被裁掉
});

test('deleteMessage 删除指定 id', () => {
  const list = [
    { id: '1', dir: 'out', type: 'text', content: 'a', ts: 1 },
    { id: '2', dir: 'out', type: 'text', content: 'b', ts: 2 },
  ];
  const after = deleteMessage(list, '1');
  assert.strictEqual(after.length, 1);
  assert.strictEqual(after[0].id, '2');
});

test('clearConversation 返回空数组', () => {
  assert.deepStrictEqual(clearConversation(), []);
});

test('lastPreview text/emoji 取内容', () => {
  assert.strictEqual(lastPreview([{ type: 'text', content: 'hi' }]), 'hi');
  assert.strictEqual(lastPreview([{ type: 'emoji', content: '😀' }]), '😀');
});

test('lastPreview voice 取 [语音]', () => {
  assert.strictEqual(lastPreview([{ type: 'voice' }]), '[语音]');
});

test('lastPreview 空列表返回空串', () => {
  assert.strictEqual(lastPreview([]), '');
});

test('lastPreview 取最后一条', () => {
  const list = [
    { type: 'text', content: 'a' },
    { type: 'text', content: 'b' },
  ];
  assert.strictEqual(lastPreview(list), 'b');
});
