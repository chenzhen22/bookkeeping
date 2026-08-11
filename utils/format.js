// 金额工具：以「分」为内部整数单位
function formatYuan(cents) {
  return (Math.round(cents) / 100).toFixed(2);
}

function parseToCents(yuanStr) {
  if (typeof yuanStr !== 'string') return 0;
  const s = yuanStr.trim();
  if (s === '') return 0;
  // 允许可选整数部分 + 最多2位小数
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return 0;
  const [intPart, decPart = ''] = s.split('.');
  const cents = parseInt(intPart, 10) * 100 + (decPart ? parseInt(decPart.padEnd(2, '0'), 10) : 0);
  return cents;
}

function formatMonthLabel(date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

module.exports = { formatYuan, parseToCents, formatMonthLabel };
