// 取最近 N 笔账单（按日期降序）。用于账单页「快捷再记」入口。
// 返回精简字段，便于直接作为记账卡片的预填模板（不含 _id → 走新增）。
function pickRecent(bills, n = 2) {
  if (!Array.isArray(bills) || !bills.length) return [];
  const sorted = bills.slice().sort((a, b) => new Date(b.date) - new Date(a.date));
  return sorted.slice(0, n).map(b => ({
    _id: b._id,
    category: b.category,
    amount: b.amount,
    note: b.note || ''
  }));
}

module.exports = { pickRecent };
