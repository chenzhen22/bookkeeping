const test = require('node:test');
const assert = require('node:assert');
const { decideRequest } = require('../cloudfunctions/requestFollow/request-logic.js');

test('参数缺失不插入', () => {
  assert.strictEqual(decideRequest([], '', 'oB').insert, false);
  assert.strictEqual(decideRequest([], 'oA', '').insert, false);
});

test('不能关注自己', () => {
  assert.strictEqual(decideRequest([], 'oA', 'oA').insert, false);
});

test('无既有记录则插入', () => {
  assert.strictEqual(decideRequest([], 'oA', 'oB').insert, true);
});

test('已有 pending 不重复插入', () => {
  const r = decideRequest([{ status: 'pending' }], 'oA', 'oB');
  assert.strictEqual(r.insert, false);
  assert.match(r.reason, /已请求/);
});

test('已 accepted 不重复插入', () => {
  const r = decideRequest([{ status: 'accepted' }], 'oA', 'oB');
  assert.strictEqual(r.insert, false);
  assert.match(r.reason, /已关注/);
});

test('rejected 记录可重新插入', () => {
  assert.strictEqual(decideRequest([{ status: 'rejected' }], 'oA', 'oB').insert, true);
});
