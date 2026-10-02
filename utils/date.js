function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}
function endOfDay(date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}
function getDayRange(date) {
  return { start: startOfDay(date), end: endOfDay(date) };
}
function getMonthRange(date) {
  const start = new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
  return { start, end };
}
function getYearRange(date) {
  const start = new Date(date.getFullYear(), 0, 1, 0, 0, 0, 0);
  const end = new Date(date.getFullYear(), 11, 31, 23, 59, 59, 999);
  return { start, end };
}
function shiftMonth(date, delta) {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1, 0, 0, 0, 0);
}
// 按 range 选日/月/年范围（本地时区，避免云函数 UTC 偏移）
function getRange(range, date) {
  if (range === 'day') return getDayRange(date);
  if (range === 'month') return getMonthRange(date);
  return getYearRange(date);
}
// 本周一（本地 00:00）。周日(0)视为上周最后一天，故回退到周一
function getMonday(date) {
  const d = startOfDay(date);
  const day = d.getDay();
  const diff = day === 0 ? -6 : 1 - day;
  d.setDate(d.getDate() + diff);
  return d;
}
// 本周至今区间：本周一 00:00 ~ 今天 23:59:59.999
function getWeekPartRange(date) {
  return { start: getMonday(date), end: endOfDay(date) };
}
// 上周同期等长区间：上周一 ~ 上周同日（与今天同星期几），用于公平环比
function getPrevWeekPartRange(date) {
  const start = getMonday(date);
  start.setDate(start.getDate() - 7);
  const end = new Date(date);
  end.setDate(end.getDate() - 7);
  end.setHours(23, 59, 59, 999);
  return { start, end };
}
// 本周已过天数（含今天）：周一=1，周日=7
function daysPassedInWeek(date) {
  const mon = getMonday(date);
  const today = startOfDay(date);
  return Math.round((today - mon) / 86400000) + 1;
}
module.exports = { getDayRange, getMonthRange, getYearRange, shiftMonth, startOfDay, endOfDay, getRange, getMonday, getWeekPartRange, getPrevWeekPartRange, daysPassedInWeek };
