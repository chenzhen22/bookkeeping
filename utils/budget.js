// 预算纯函数：金额统一以「分」为单位，避免在页面里写分支逻辑
function clamp(v, lo, hi) {
  return Math.max(lo, Math.min(hi, v));
}

/**
 * 计算预算进度
 * @param {number} budgetCents 月度预算（分），<=0 表示未设置
 * @param {number} spentCents  本月已花（分）
 * @returns {{hasBudget:boolean, remainingCents:number, overspent:boolean, percent:number, percentClamped:number}}
 */
function computeBudget(budgetCents, spentCents) {
  const hasBudget = budgetCents > 0;
  const remainingCents = budgetCents - spentCents;
  const overspent = hasBudget && spentCents > budgetCents;
  const percent = hasBudget ? (spentCents / budgetCents) * 100 : 0;
  return {
    hasBudget,
    remainingCents,
    overspent,
    percent,                          // 可能 >100（超支时）
    percentClamped: clamp(percent, 0, 100)
  };
}

// 预算「本月已提醒」去重用的月份键：YYYY-MM
function budgetKeyFor(date) {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, '0');
  return `${y}-${m}`;
}

module.exports = { computeBudget, budgetKeyFor, clamp };
