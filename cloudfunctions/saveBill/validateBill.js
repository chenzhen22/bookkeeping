const MAX_CENTS = 1000000000; // 单笔上限 1000万元(分)
function validateBill(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: '参数为空' };
  const { amount, category, note, date } = input;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || !Number.isInteger(amount)) {
    return { ok: false, error: '金额必须是整数分' };
  }
  if (amount <= 0) return { ok: false, error: '金额必须大于0' };
  if (amount > MAX_CENTS) return { ok: false, error: '金额超出上限' };
  if (!category || typeof category !== 'string') return { ok: false, error: '缺少分类' };
  const d = date ? new Date(date) : null;
  if (!d || isNaN(d.getTime())) return { ok: false, error: '日期无效' };
  return { ok: true, data: { amount, category: category.trim(), note: (note || '').toString().trim(), date: d } };
}
module.exports = { validateBill };
