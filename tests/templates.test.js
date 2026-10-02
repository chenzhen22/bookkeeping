const test = require('node:test');
const assert = require('node:assert');
const { extractTemplates } = require('../utils/templates.js');

test('按频次降序取 Top N', () => {
  const bills = [
    { amount: 500, category: 'food' },
    { amount: 500, category: 'food' },
    { amount: 500, category: 'food' },
    { amount: 300, category: 'transit' },
    { amount: 300, category: 'transit' },
    { amount: 1200, category: 'shopping' }
  ];
  const list = extractTemplates(bills, 3);
  assert.strictEqual(list.length, 3);
  assert.strictEqual(list[0].category, 'food');
  assert.strictEqual(list[0].count, 3);
  assert.strictEqual(list[1].category, 'transit');
  assert.strictEqual(list[1].count, 2);
  assert.strictEqual(list[2].category, 'shopping');
  assert.strictEqual(list[2].count, 1);
});

test('组合不足 topN 时返回全部', () => {
  const bills = [
    { amount: 500, category: 'food' },
    { amount: 300, category: 'transit' }
  ];
  const list = extractTemplates(bills, 3);
  assert.strictEqual(list.length, 2);
});

test('过滤无效金额与空分类', () => {
  const bills = [
    { amount: 0, category: 'food' },
    { amount: 500, category: '' },
    { amount: 500, category: 'food' },
    { amount: 500, category: 'food' }
  ];
  const list = extractTemplates(bills, 3);
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].category, 'food');
});

test('同一分类不同金额算不同模板', () => {
  const bills = [
    { amount: 500, category: 'food' },
    { amount: 800, category: 'food' },
    { amount: 800, category: 'food' }
  ];
  const list = extractTemplates(bills, 3);
  assert.strictEqual(list.length, 2);
  assert.strictEqual(list[0].amount, 800); // 频次更高
  assert.strictEqual(list[0].count, 2);
});

test('频次相同时按金额降序', () => {
  const bills = [
    { amount: 300, category: 'a' },
    { amount: 900, category: 'b' },
    { amount: 300, category: 'a' },
    { amount: 900, category: 'b' }
  ];
  const list = extractTemplates(bills, 3);
  assert.strictEqual(list[0].category, 'b'); // 金额大者在前（频次相同）
  assert.strictEqual(list[1].category, 'a');
});

test('空账单返回空数组', () => {
  assert.deepStrictEqual(extractTemplates([], 3), []);
  assert.deepStrictEqual(extractTemplates(null, 3), []);
});
