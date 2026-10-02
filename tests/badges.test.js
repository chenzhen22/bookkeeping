const test = require('node:test');
const assert = require('node:assert');
const { computeBadges } = require('../utils/badges.js');

function base(over = {}) {
  return Object.assign({ streak: 0, hasFirstBill: false, monthlyBudget: 0, monthTotal: 0, monthCount: 0 }, over);
}

test('初始状态：第一笔未解锁，共 6 个徽章', () => {
  const list = computeBadges(base());
  const first = list.find(b => b.key === 'first');
  assert.strictEqual(first.unlocked, false);
  assert.strictEqual(first.progress, '去记第一笔');
  assert.strictEqual(list.length, 6);
});

test('记过第一笔：启程解锁', () => {
  const list = computeBadges(base({ hasFirstBill: true }));
  assert.strictEqual(list.find(b => b.key === 'first').unlocked, true);
});

test('连续打卡分级：7 / 21 / 100', () => {
  assert.strictEqual(computeBadges(base({ streak: 7 })).find(b => b.key === 's7').unlocked, true);
  assert.strictEqual(computeBadges(base({ streak: 20 })).find(b => b.key === 's21').unlocked, false);
  assert.strictEqual(computeBadges(base({ streak: 21 })).find(b => b.key === 's21').unlocked, true);
  assert.strictEqual(computeBadges(base({ streak: 100 })).find(b => b.key === 's100').unlocked, true);
  assert.strictEqual(computeBadges(base({ streak: 4 })).find(b => b.key === 's7').progress, '还差3天');
});

test('预算守护：需设预算、未超、满 5 笔', () => {
  const ok = computeBadges(base({ monthlyBudget: 200000, monthTotal: 150000, monthCount: 5 }));
  assert.strictEqual(ok.find(b => b.key === 'guard').unlocked, true);
  const few = computeBadges(base({ monthlyBudget: 200000, monthTotal: 150000, monthCount: 3 }));
  assert.strictEqual(few.find(b => b.key === 'guard').unlocked, false);
  assert.strictEqual(few.find(b => b.key === 'guard').progress, '还差2笔');
  const over = computeBadges(base({ monthlyBudget: 200000, monthTotal: 250000, monthCount: 5 }));
  assert.strictEqual(over.find(b => b.key === 'guard').unlocked, false);
  assert.strictEqual(over.find(b => b.key === 'guard').progress, '已超预算');
  const nb = computeBadges(base({ monthCount: 5 }));
  assert.strictEqual(nb.find(b => b.key === 'guard').progress, '未设预算');
});

test('省钱达人：本月已省 ≥ 30%', () => {
  const ok = computeBadges(base({ monthlyBudget: 200000, monthTotal: 100000, monthCount: 5 }));
  assert.strictEqual(ok.find(b => b.key === 'saver').unlocked, true);
  const low = computeBadges(base({ monthlyBudget: 200000, monthTotal: 160000, monthCount: 5 }));
  assert.strictEqual(low.find(b => b.key === 'saver').unlocked, false);
  assert.strictEqual(low.find(b => b.key === 'saver').progress, '已省20%');
  const nb = computeBadges(base({ monthCount: 5 }));
  assert.strictEqual(nb.find(b => b.key === 'saver').progress, '未设预算');
});
