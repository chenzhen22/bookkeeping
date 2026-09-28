const test = require('node:test');
const assert = require('node:assert');
const { pickRecent } = require('../utils/recent.js');

test('pickRecent 按日期降序取前 N', () => {
  const bills = [
    { _id: 'a', date: '2026-09-20T10:00:00', category: 'food', amount: 100, note: '' },
    { _id: 'b', date: '2026-09-24T10:00:00', category: 'food', amount: 200, note: '午饭' },
    { _id: 'c', date: '2026-09-22T10:00:00', category: 'transport', amount: 50, note: '' }
  ];
  const r = pickRecent(bills, 2);
  assert.strictEqual(r.length, 2);
  assert.strictEqual(r[0]._id, 'b');
  assert.strictEqual(r[1]._id, 'c');
});

test('pickRecent 不足 N 返回全部', () => {
  const bills = [{ _id: 'a', date: '2026-09-24', category: 'food', amount: 100, note: '' }];
  assert.strictEqual(pickRecent(bills, 3).length, 1);
});

test('pickRecent 空/非数组安全返回 []', () => {
  assert.deepStrictEqual(pickRecent([], 2), []);
  assert.deepStrictEqual(pickRecent(null, 2), []);
  assert.deepStrictEqual(pickRecent(undefined, 2), []);
});

test('pickRecent 默认取 2 笔', () => {
  const bills = [0, 1, 2, 3].map(n => ({ _id: 'b' + n, date: `2026-09-2${n}T00:00:00` }));
  assert.strictEqual(pickRecent(bills).length, 2);
});
