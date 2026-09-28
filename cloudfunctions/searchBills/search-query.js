// 账单搜索条件构造（纯函数，便于单元测试）。
// cmd: 数据库 Command（gte/lte/and）；RegExpCtor: 正则构造器（db.RegExp）
// 返回查询 where 对象，金额单位为「分」，与 bills 集合一致。
function escapeRegex(s) {
  return String(s).replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

function buildSearchWhere(q, viewOpenid, cmd, RegExpCtor) {
  const where = { _openid: viewOpenid };
  if (q.category) where.category = q.category;

  const amt = [];
  if (typeof q.min === 'number' && Number.isFinite(q.min)) amt.push(cmd.gte(q.min));
  if (typeof q.max === 'number' && Number.isFinite(q.max)) amt.push(cmd.lte(q.max));
  if (amt.length === 1) where.amount = amt[0];
  else if (amt.length === 2) where.amount = cmd.and(amt[0], amt[1]);

  if (q.start && q.end) {
    where.date = cmd.and(cmd.gte(new Date(q.start)), cmd.lte(new Date(q.end)));
  }

  if (q.keyword) {
    where.note = RegExpCtor({ regexp: escapeRegex(q.keyword), options: 'i' });
  }
  return where;
}

module.exports = { buildSearchWhere, escapeRegex };
