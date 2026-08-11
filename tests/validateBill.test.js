const test = require('node:test');
const assert = require('node:assert');
const { validateBill } = require('../cloudfunctions/saveBill/validateBill.js');

test('合法账单通过', () => {
  const r = validateBill({ amount: 2850, category: 'food', note: '午餐', date: '2026-08-11' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.amount, 2850);
  assert.ok(r.data.date instanceof Date);
});

test('金额非正数拒绝', () => {
  assert.strictEqual(validateBill({ amount: 0, category: 'food', date: '2026-08-11' }).ok, false);
  assert.strictEqual(validateBill({ amount: -5, category: 'food', date: '2026-08-11' }).ok, false);
});

test('金额超上限(1000万元=10亿元分)拒绝', () => {
  assert.strictEqual(validateBill({ amount: 10000000000, category: 'food', date: '2026-08-11' }).ok, false);
});

test('缺分类拒绝', () => {
  assert.strictEqual(validateBill({ amount: 100, date: '2026-08-11' }).ok, false);
});

test('缺日期拒绝', () => {
  assert.strictEqual(validateBill({ amount: 100, category: 'food' }).ok, false);
});
