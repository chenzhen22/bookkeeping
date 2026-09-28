const { formatYuan } = require('./format.js');

// 环比洞察：把「数据展示」升级为「洞察」。
// cur/prev: { total(分), byCategory: [{ category, amount(分) }] }
// catNameMap: { food: '餐饮', ... }  分类 key → 中文名
// 返回 { show, dir, deltaLabel, pct, hasPrev, summary, topCat }
function computeInsight(cur, prev, catNameMap = {}) {
  const ct = cur.total || 0;
  // 本月没记账就不展示环比（洞察是「看自己本月花得怎样」）
  if (ct === 0) return { show: false };

  const pt = prev.total || 0;
  const delta = ct - pt;
  const hasPrev = pt > 0;
  const pct = hasPrev ? Math.round((delta / pt) * 100) : null;
  const dir = delta > 0 ? 'up' : delta < 0 ? 'down' : 'flat';

  // 分类对比：找变化绝对值最大的一个分类
  const cMap = {}, pMap = {};
  (cur.byCategory || []).forEach(c => { cMap[c.category] = c.amount; });
  (prev.byCategory || []).forEach(c => { pMap[c.category] = c.amount; });
  const keys = new Set([...Object.keys(cMap), ...Object.keys(pMap)]);
  let top = null;
  keys.forEach(k => {
    const d = (cMap[k] || 0) - (pMap[k] || 0);
    if (d === 0) return;
    if (!top || Math.abs(d) > Math.abs(top.delta)) top = { key: k, delta: d };
  });
  const topCat = top
    ? {
        key: top.key,
        name: catNameMap[top.key] || top.key,
        dir: top.delta > 0 ? 'up' : 'down',
        deltaLabel: (top.delta > 0 ? '+' : '-') + formatYuan(Math.abs(top.delta))
      }
    : null;

  // 一句话摘要
  let summary;
  if (pt === 0) summary = '上月还没记账，这个月从零开始积累';
  else if (dir === 'flat') summary = '支出和上月基本持平';
  else {
    const word = dir === 'up' ? '多' : '少';
    summary = `比上月${word}花${pct > 0 ? '+' : ''}${pct}%`;
    if (topCat) summary += `，主要是「${topCat.name}」${topCat.dir === 'up' ? '增加' : '减少'}`;
  }

  return {
    show: true,
    dir,
    deltaLabel: (delta > 0 ? '+' : '-') + formatYuan(Math.abs(delta)),
    pct,
    hasPrev,
    curLabel: formatYuan(ct),
    prevLabel: formatYuan(pt),
    summary,
    topCat
  };
}

module.exports = { computeInsight };
