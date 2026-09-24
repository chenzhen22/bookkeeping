const test = require('node:test');
const assert = require('node:assert');
const { dateKeyUTC8, prevKey, computeStreak } = require('../cloudfunctions/getStreak/streak.js');
const { pickOpenidsToRemind, beijingKey, buildDailyData } = require('../cloudfunctions/dailyRemind/remind-select.js');

test('computeStreak 今天已记：连续 3 天', () => {
  assert.strictEqual(computeStreak(['2026-09-22', '2026-09-23', '2026-09-24'], '2026-09-24'), 3);
});

test('computeStreak 今天未记不打断：从昨天起算', () => {
  assert.strictEqual(computeStreak(['2026-09-21', '2026-09-22', '2026-09-23'], '2026-09-24'), 3);
});

test('computeStreak 断档归零重计', () => {
  assert.strictEqual(computeStreak(['2026-09-20', '2026-09-24'], '2026-09-24'), 1);
});

test('computeStreak 空账单为 0', () => {
  assert.strictEqual(computeStreak([], '2026-09-24'), 0);
  assert.strictEqual(computeStreak(null, '2026-09-24'), 0);
});

test('computeStreak 跨月连击', () => {
  assert.strictEqual(computeStreak(['2026-08-31', '2026-09-01'], '2026-09-01'), 2);
});

test('computeStreak 跨年连击', () => {
  assert.strictEqual(computeStreak(['2025-12-31', '2026-01-01'], '2026-01-01'), 2);
});

test('prevKey 跨月/跨年', () => {
  assert.strictEqual(prevKey('2026-09-01'), '2026-08-31');
  assert.strictEqual(prevKey('2026-01-01'), '2025-12-31');
});

test('dateKeyUTC8 按 UTC+8 归日', () => {
  // 2026-09-24 17:00 UTC = 北京时间 25 日 01:00
  assert.strictEqual(dateKeyUTC8(Date.UTC(2026, 8, 24, 17, 0, 0)), '2026-09-25');
  assert.strictEqual(dateKeyUTC8(Date.UTC(2026, 8, 24, 15, 59, 0)), '2026-09-24');
});

test('beijingKey 与 dateKeyUTC8 一致', () => {
  assert.strictEqual(beijingKey(Date.UTC(2026, 8, 24, 17, 0, 0)), '2026-09-25');
});

test('pickOpenidsToRemind 过滤已记账用户', () => {
  const recorded = new Set(['oA']);
  assert.deepStrictEqual(pickOpenidsToRemind(['oA', 'oB', 'oC'], recorded), ['oB', 'oC']);
  assert.deepStrictEqual(pickOpenidsToRemind([], recorded), []);
});

test('buildDailyData 字段与长度约束', () => {
  const d = buildDailyData();
  assert.strictEqual(d.name2.value, '薄荷账');
  assert.ok(d.thing3.value.length <= 20);
});
