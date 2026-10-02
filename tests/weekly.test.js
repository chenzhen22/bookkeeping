const test = require('node:test');
const assert = require('node:assert');
const { computeWeekly } = require('../utils/weekly.js');

test('本周有支出、上周也有：计算环比与日均', () => {
  const r = computeWeekly(50000, 40000, 5); // 本周500 上周400 已过5天
  assert.strictEqual(r.curLabel, '500.00');
  assert.strictEqual(r.prevLabel, '400.00');
  assert.strictEqual(r.dir, 'up');
  assert.strictEqual(r.pct, 25);
  assert.strictEqual(r.deltaLabel, '+100.00');
  assert.strictEqual(r.avgLabel, '100.00'); // 500/5
  assert.strictEqual(r.hasPrev, true);
});

test('本周少花：dir=down 且 pct 为负', () => {
  const r = computeWeekly(30000, 40000, 5);
  assert.strictEqual(r.dir, 'down');
  assert.strictEqual(r.pct, -25);
  assert.strictEqual(r.deltaLabel, '-100.00');
});

test('与上周持平', () => {
  const r = computeWeekly(40000, 40000, 3);
  assert.strictEqual(r.dir, 'flat');
  assert.strictEqual(r.pct, 0);
});

test('上周无记录：hasPrev=false、pct=null', () => {
  const r = computeWeekly(20000, 0, 2);
  assert.strictEqual(r.hasPrev, false);
  assert.strictEqual(r.pct, null);
  assert.strictEqual(r.avgLabel, '100.00'); // 200/2
});

test('本周零支出不报错', () => {
  const r = computeWeekly(0, 0, 1);
  assert.strictEqual(r.curLabel, '0.00');
  assert.strictEqual(r.dir, 'flat');
  assert.strictEqual(r.hasPrev, false);
});

test('daysPassed 至少按 1 算，避免除零', () => {
  const r = computeWeekly(10000, 5000, 0);
  assert.strictEqual(r.avgLabel, '100.00');
});
