const test = require('node:test');
const assert = require('node:assert');
const { buildSearchWhere, escapeRegex } = require('../cloudfunctions/searchBills/search-query.js');

// 模拟数据库 Command / RegExp 构造器
const cmd = {
  gte: (x) => ({ __op: 'gte', x }),
  lte: (x) => ({ __op: 'lte', x }),
  and: (...a) => ({ __op: 'and', a })
};
const RegExpCtor = (o) => ({ __op: 'regexp', o });

test('buildSearchWhere: 仅关键词 → note 正则忽略大小写且转义', () => {
  const w = buildSearchWhere({ keyword: '咖啡(a.b)' }, 'u1', cmd, RegExpCtor);
  assert.strictEqual(w._openid, 'u1');
  assert.deepStrictEqual(w.note, { __op: 'regexp', o: { regexp: '咖啡\\(a\\.b\\)', options: 'i' } });
  assert.strictEqual(w.category, undefined);
  assert.strictEqual(w.amount, undefined);
});

test('buildSearchWhere: 分类精确匹配', () => {
  const w = buildSearchWhere({ category: 'food' }, 'u1', cmd, RegExpCtor);
  assert.strictEqual(w.category, 'food');
  assert.strictEqual(w.note, undefined);
});

test('buildSearchWhere: 仅下限 → gte', () => {
  const w = buildSearchWhere({ min: 100 }, 'u1', cmd, RegExpCtor);
  assert.deepStrictEqual(w.amount, { __op: 'gte', x: 100 });
});

test('buildSearchWhere: 仅上限 → lte', () => {
  const w = buildSearchWhere({ max: 500 }, 'u1', cmd, RegExpCtor);
  assert.deepStrictEqual(w.amount, { __op: 'lte', x: 500 });
});

test('buildSearchWhere: 上下限 → and(gte,lte)', () => {
  const w = buildSearchWhere({ min: 100, max: 500 }, 'u1', cmd, RegExpCtor);
  assert.strictEqual(w.amount.__op, 'and');
  assert.strictEqual(w.amount.a.length, 2);
  assert.deepStrictEqual(w.amount.a[0], { __op: 'gte', x: 100 });
  assert.deepStrictEqual(w.amount.a[1], { __op: 'lte', x: 500 });
});

test('buildSearchWhere: 日期区间 → and(gte, lte)', () => {
  const w = buildSearchWhere({ start: '2026-01-01', end: '2026-12-31' }, 'u1', cmd, RegExpCtor);
  assert.strictEqual(w.date.__op, 'and');
  assert.strictEqual(w.date.a.length, 2);
});

test('buildSearchWhere: 全条件组合', () => {
  const w = buildSearchWhere({ keyword: '奶茶', category: 'food', min: 0, max: 9999, start: '2026-01-01', end: '2026-12-31' }, 'u1', cmd, RegExpCtor);
  assert.strictEqual(w._openid, 'u1');
  assert.strictEqual(w.category, 'food');
  assert.ok(w.note);
  assert.ok(w.amount);
  assert.ok(w.date);
});

test('escapeRegex: 转义正则特殊字符', () => {
  assert.strictEqual(escapeRegex('a.b*c'), 'a\\.b\\*c');
  assert.strictEqual(escapeRegex('(x)'), '\\(x\\)');
});
