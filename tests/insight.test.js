const test = require('node:test');
const assert = require('node:assert');
const { computeInsight } = require('../utils/insight.js');

const CATS = { food: '餐饮', transport: '交通', shop: '购物' };

test('computeInsight 支出上涨：dir/涨跌/Top分类', () => {
  const r = computeInsight(
    { total: 120000, byCategory: [{ category: 'food', amount: 80000 }, { category: 'transport', amount: 40000 }] },
    { total: 100000, byCategory: [{ category: 'food', amount: 60000 }, { category: 'transport', amount: 40000 }] },
    CATS
  );
  assert.strictEqual(r.show, true);
  assert.strictEqual(r.dir, 'up');
  assert.strictEqual(r.deltaLabel, '+200.00');
  assert.strictEqual(r.pct, 20);
  assert.strictEqual(r.topCat.name, '餐饮');
  assert.strictEqual(r.topCat.dir, 'up');
  assert.strictEqual(r.topCat.deltaLabel, '+200.00');
});

test('computeInsight 支出下降：Top 取降幅最大的分类', () => {
  const r = computeInsight(
    { total: 68000, byCategory: [{ category: 'food', amount: 30000 }, { category: 'transport', amount: 38000 }] },
    { total: 100000, byCategory: [{ category: 'food', amount: 60000 }, { category: 'transport', amount: 40000 }] },
    CATS
  );
  assert.strictEqual(r.dir, 'down');
  assert.strictEqual(r.deltaLabel, '-320.00');
  assert.strictEqual(r.pct, -32);
  assert.strictEqual(r.topCat.name, '餐饮');
  assert.strictEqual(r.topCat.dir, 'down');
  assert.strictEqual(r.topCat.deltaLabel, '-300.00');
});

test('computeInsight 持平：无 Top分类', () => {
  const r = computeInsight(
    { total: 100000, byCategory: [{ category: 'food', amount: 60000 }, { category: 'transport', amount: 40000 }] },
    { total: 100000, byCategory: [{ category: 'food', amount: 60000 }, { category: 'transport', amount: 40000 }] },
    CATS
  );
  assert.strictEqual(r.dir, 'flat');
  assert.strictEqual(r.topCat, null);
});

test('computeInsight 上月为 0：hasPrev=false', () => {
  const r = computeInsight(
    { total: 50000, byCategory: [{ category: 'food', amount: 50000 }] },
    { total: 0, byCategory: [] },
    CATS
  );
  assert.strictEqual(r.show, true);
  assert.strictEqual(r.hasPrev, false);
  assert.strictEqual(r.pct, null);
  assert.ok(/上月/.test(r.summary));
});

test('computeInsight 双方都为 0：不展示', () => {
  const r = computeInsight({ total: 0, byCategory: [] }, { total: 0, byCategory: [] }, CATS);
  assert.strictEqual(r.show, false);
});

test('computeInsight 本月 0、上月有数据：不展示', () => {
  const r = computeInsight({ total: 0, byCategory: [] }, { total: 100000, byCategory: [] }, CATS);
  assert.strictEqual(r.show, false);
});
