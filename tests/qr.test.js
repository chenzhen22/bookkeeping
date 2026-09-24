const test = require('node:test');
const assert = require('node:assert');
const { buildFollowPayload, parseFollowPayload, buildFollowPath, parseFollowShareQuery } = require('../utils/qr.js');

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

test('buildFollowPath 拼接 target 与编码后的 nick', () => {
  assert.strictEqual(buildFollowPath('oA', '小明'), '/pages/follow/follow?target=oA&nick=' + encodeURIComponent('小明'));
});

test('buildFollowPath nick 为空时省略 nick 参数', () => {
  assert.strictEqual(buildFollowPath('oA', ''), '/pages/follow/follow?target=oA');
  assert.strictEqual(buildFollowPath('oA', null), '/pages/follow/follow?target=oA');
});

test('buildFollowPath openid 非法返回 null', () => {
  assert.strictEqual(buildFollowPath('', 'x'), null);
  assert.strictEqual(buildFollowPath(null, 'x'), null);
  assert.strictEqual(buildFollowPath('a/b', 'x'), null);
});

test('parseFollowShareQuery 合法解析', () => {
  assert.deepStrictEqual(
    parseFollowShareQuery({ target: 'oA', nick: encodeURIComponent('小明') }),
    { target: 'oA', nick: '小明' }
  );
  assert.deepStrictEqual(parseFollowShareQuery({ target: 'oA' }), { target: 'oA', nick: '' });
});

test('parseFollowShareQuery 非法入参返回 null', () => {
  assert.strictEqual(parseFollowShareQuery({}), null);
  assert.strictEqual(parseFollowShareQuery({ target: '' }), null);
  assert.strictEqual(parseFollowShareQuery({ target: 'a/b' }), null);
  assert.strictEqual(parseFollowShareQuery(null), null);
  assert.strictEqual(parseFollowShareQuery({ target: 123 }), null);
});
