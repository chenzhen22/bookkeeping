const test = require('node:test');
const assert = require('node:assert');
const { isMutual } = require('../cloudfunctions/listChats/mutual.js');

test('双向 accepted 返回 peer', () => {
  const outgoing = [{ followerOpenid: 'me', targetOpenid: 'peer', status: 'accepted' }];
  const incoming = [{ followerOpenid: 'peer', targetOpenid: 'me', status: 'accepted' }];
  assert.deepStrictEqual(isMutual(outgoing, incoming, 'me'), ['peer']);
});

test('仅单向 accepted 不返回', () => {
  const outgoing = [{ followerOpenid: 'me', targetOpenid: 'peer', status: 'accepted' }];
  const incoming = [];
  assert.deepStrictEqual(isMutual(outgoing, incoming, 'me'), []);
});

test('pending 不算', () => {
  const outgoing = [{ followerOpenid: 'me', targetOpenid: 'peer', status: 'accepted' }];
  const incoming = [{ followerOpenid: 'peer', targetOpenid: 'me', status: 'pending' }];
  assert.deepStrictEqual(isMutual(outgoing, incoming, 'me'), []);
});

test('多个相互关注', () => {
  const outgoing = [
    { followerOpenid: 'me', targetOpenid: 'a', status: 'accepted' },
    { followerOpenid: 'me', targetOpenid: 'b', status: 'accepted' },
  ];
  const incoming = [
    { followerOpenid: 'a', targetOpenid: 'me', status: 'accepted' },
    { followerOpenid: 'b', targetOpenid: 'me', status: 'accepted' },
  ];
  assert.deepStrictEqual(isMutual(outgoing, incoming, 'me'), ['a', 'b']);
});

test('空入参安全', () => {
  assert.deepStrictEqual(isMutual([], [], 'me'), []);
  assert.deepStrictEqual(isMutual(null, null, 'me'), []);
});
