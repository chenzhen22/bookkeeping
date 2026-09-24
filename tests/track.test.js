const test = require('node:test');
const assert = require('node:assert');
const { sanitizeProps, track, _setSender } = require('../utils/track.js');

test('sanitizeProps 只保留 string/number/boolean', () => {
  assert.deepStrictEqual(
    sanitizeProps({ a: 'x', b: 1, c: true, d: null, e: undefined, f: { g: 1 }, h: [1] }),
    { a: 'x', b: 1, c: true }
  );
});

test('sanitizeProps NaN 视为无效丢弃，Infinity 保留', () => {
  const out = sanitizeProps({ nan: NaN, inf: Infinity });
  assert.deepStrictEqual(out, { inf: Infinity });
});

test('sanitizeProps 非对象入参返回空对象', () => {
  assert.deepStrictEqual(sanitizeProps(null), {});
  assert.deepStrictEqual(sanitizeProps('x'), {});
  assert.deepStrictEqual(sanitizeProps(undefined), {});
});

test('track 调用注入的 sender，参数为清洗后的键值', () => {
  let calls = [];
  _setSender((name, props) => calls.push([name, props]));
  track('share_click', { page: 'bills', bad: { x: 1 } });
  assert.deepStrictEqual(calls, [['share_click', { page: 'bills' }]]);
  _setSender(null);
});

test('track sender 抛异常不外泄', () => {
  _setSender(() => { throw new Error('boom'); });
  assert.doesNotThrow(() => track('any_event', {}));
  _setSender(null);
});

test('track 事件名非法（非非空字符串）不调用 sender', () => {
  let calls = [];
  _setSender((name) => calls.push(name));
  track('', {});
  track(null, {});
  track(123, {});
  assert.deepStrictEqual(calls, []);
  _setSender(null);
});
