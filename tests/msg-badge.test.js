const test = require('node:test');
const assert = require('node:assert');
const { badgeTextForUnread } = require('../utils/msg-badge.js');

test('badgeTextForUnread 无会话或全部0未读时返回 null（移除角标）', () => {
  assert.strictEqual(badgeTextForUnread([]), null);
  assert.strictEqual(badgeTextForUnread([{ peerOpenid: 'a', unread: 0 }, { peerOpenid: 'b', unread: 0 }]), null);
});

test('badgeTextForUnread 汇总各会话未读数', () => {
  assert.strictEqual(badgeTextForUnread([{ peerOpenid: 'a', unread: 1 }]), '1');
  assert.strictEqual(badgeTextForUnread([{ peerOpenid: 'a', unread: 1 }, { peerOpenid: 'b', unread: 2 }]), '3');
});

test('badgeTextForUnread 总数超过99显示 99+', () => {
  assert.strictEqual(badgeTextForUnread([{ peerOpenid: 'a', unread: 100 }]), '99+');
  assert.strictEqual(badgeTextForUnread([{ peerOpenid: 'a', unread: 50 }, { peerOpenid: 'b', unread: 60 }]), '99+');
});

test('badgeTextForUnread 容错：缺失/非数字 unread 视为0', () => {
  assert.strictEqual(badgeTextForUnread([{ peerOpenid: 'a' }, { peerOpenid: 'b', unread: 'x' }, { peerOpenid: 'c', unread: 2 }]), '2');
});
