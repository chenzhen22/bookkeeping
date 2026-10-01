const test = require('node:test');
const assert = require('node:assert');
const { computeBudget, budgetKeyFor } = require('../utils/budget.js');

test('computeBudget 无预算：hasBudget=false', () => {
  const r = computeBudget(0, 5000);
  assert.strictEqual(r.hasBudget, false);
  assert.strictEqual(r.overspent, false);
  assert.strictEqual(r.percent, 0);
});

test('computeBudget 预算内：percent=50 不超支', () => {
  const r = computeBudget(10000, 5000);
  assert.strictEqual(r.hasBudget, true);
  assert.strictEqual(r.remainingCents, 5000);
  assert.strictEqual(r.overspent, false);
  assert.strictEqual(r.percent, 50);
  assert.strictEqual(r.percentClamped, 50);
});

test('computeBudget 正好用尽：percent=100 不算超支', () => {
  const r = computeBudget(10000, 10000);
  assert.strictEqual(r.overspent, false);
  assert.strictEqual(r.remainingCents, 0);
  assert.strictEqual(r.percent, 100);
  assert.strictEqual(r.percentClamped, 100);
});

test('computeBudget 超支：overspent=true, percentClamped=100', () => {
  const r = computeBudget(10000, 12000);
  assert.strictEqual(r.overspent, true);
  assert.strictEqual(r.remainingCents, -2000);
  assert.strictEqual(r.percent, 120);
  assert.strictEqual(r.percentClamped, 100);
});

test('computeBudget 负数 spent 边界安全', () => {
  const r = computeBudget(10000, -100);
  assert.strictEqual(r.overspent, false);
  assert.strictEqual(r.remainingCents, 10100);
  assert.strictEqual(r.percent, -1);
  assert.strictEqual(r.percentClamped, 0);
});

test('budgetKeyFor 返回 YYYY-MM', () => {
  assert.strictEqual(budgetKeyFor(new Date(2026, 8, 15)), '2026-09');
  assert.strictEqual(budgetKeyFor(new Date(2026, 0, 1)), '2026-01');
});
