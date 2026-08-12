const test = require('node:test');
const assert = require('node:assert');
const { buildFollowPayload, parseFollowPayload } = require('../utils/qr.js');

test('buildFollowPayload 拼接前缀', () => {
  assert.strictEqual(buildFollowPayload('oABC'), 'bohe:follow:oABC');
});

test('parseFollowPayload 合法返回 openid', () => {
  assert.strictEqual(parseFollowPayload('bohe:follow:oABC'), 'oABC');
});

test('parseFollowPayload 非法前缀返回 null', () => {
  assert.strictEqual(parseFollowPayload('https://x.com/y'), null);
  assert.strictEqual(parseFollowPayload(''), null);
  assert.strictEqual(parseFollowPayload(null), null);
  assert.strictEqual(parseFollowPayload('bohe:follow:'), null);
});
