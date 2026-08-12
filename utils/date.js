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
module.exports = { getDayRange, getMonthRange, getYearRange, shiftMonth, startOfDay, endOfDay, getRange };
