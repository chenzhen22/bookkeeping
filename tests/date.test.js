const test = require('node:test');
const assert = require('node:assert');
const { getMonthRange, getYearRange, getDayRange, shiftMonth, getRange, getMonday, getWeekPartRange, getPrevWeekPartRange, daysPassedInWeek } = require('../utils/date.js');

test('getMonthRange 返回月起 00:00:00 到月末 23:59:59.999', () => {
  const { start, end } = getMonthRange(new Date('2026-08-15T10:00:00'));
  assert.strictEqual(start.getMonth(), 7); // 8月=索引7
  assert.strictEqual(start.getDate(), 1);
  assert.strictEqual(end.getMonth(), 7);
  assert.strictEqual(end.getDate(), 31);
});

test('getYearRange 返回全年范围', () => {
  const { start, end } = getYearRange(new Date('2026-06-15'));
  assert.strictEqual(start.getMonth(), 0);
  assert.strictEqual(start.getDate(), 1);
  assert.strictEqual(end.getMonth(), 11);
  assert.strictEqual(end.getDate(), 31);
});

test('getDayRange 返回当日全天范围', () => {
  const { start, end } = getDayRange(new Date('2026-08-11T15:30:00'));
  assert.strictEqual(start.getHours(), 0);
  assert.strictEqual(end.getHours(), 23);
});

test('shiftMonth 月份增减', () => {
  const d = new Date('2026-08-15');
  assert.strictEqual(shiftMonth(d, -1).getMonth(), 6); // 上月7月
  assert.strictEqual(shiftMonth(d, 1).getMonth(), 8);  // 下月9月
  assert.strictEqual(shiftMonth(d, -8).getFullYear(), 2025); // 跨年
});

test('getRange 按 range 分派', () => {
  const d = new Date('2026-08-15T10:00:00');
  assert.strictEqual(getRange('day', d).start.getDate(), 15);
  assert.strictEqual(getRange('day', d).end.getHours(), 23);
  assert.strictEqual(getRange('month', d).start.getDate(), 1);
  assert.strictEqual(getRange('month', d).end.getDate(), 31);
  assert.strictEqual(getRange('year', d).start.getMonth(), 0);
  assert.strictEqual(getRange('year', d).end.getMonth(), 11);
});

test('getMonday 取本周一，周日记上周一', () => {
  assert.strictEqual(getMonday(new Date('2026-08-11T10:00:00')).getDate(), 10); // 周二 -> 周一08-10
  assert.strictEqual(getMonday(new Date('2026-08-09T10:00:00')).getDate(), 3);  // 周日 -> 上周一08-03
  assert.strictEqual(getMonday(new Date('2026-08-10T10:00:00')).getDate(), 10); // 周一 -> 08-10
});

test('getWeekPartRange 与 getPrevWeekPartRange 等长且错开 7 天', () => {
  const d = new Date('2026-08-12T15:00:00'); // 周三
  const cur = getWeekPartRange(d);
  const prev = getPrevWeekPartRange(d);
  const curDays = Math.round((cur.end - cur.start) / 86400000);
  const prevDays = Math.round((prev.end - prev.start) / 86400000);
  assert.strictEqual(curDays, prevDays); // 等长，公平环比
  assert.strictEqual(Math.round((cur.start - prev.start) / 86400000), 7); // 错开一周
});

test('daysPassedInWeek 周一到周日为 1~7', () => {
  assert.strictEqual(daysPassedInWeek(new Date('2026-08-10T10:00:00')), 1); // 周一
  assert.strictEqual(daysPassedInWeek(new Date('2026-08-12T10:00:00')), 3); // 周三
  assert.strictEqual(daysPassedInWeek(new Date('2026-08-16T10:00:00')), 7); // 周日
});
