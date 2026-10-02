// 成就徽章（纯函数，零依赖，纯前端游戏化留存）
// 输入：{ streak(连续天数), hasFirstBill(是否记过第一笔), monthlyBudget(分), monthTotal(本月已花分), monthCount(本月笔数) }
// 输出：徽章数组，每项 { key, icon, name, desc, unlocked, progress }
const BADGE_DEFS = [
  {
    key: 'first', icon: '🌱', name: '启程', desc: '记下第一笔账',
    test: (s) => s.hasFirstBill,
    progress: (s) => s.hasFirstBill ? '' : '去记第一笔'
  },
  {
    key: 's7', icon: '🔥', name: '打卡7天', desc: '连续记账满 7 天',
    test: (s) => s.streak >= 7,
    progress: (s) => s.streak >= 7 ? '' : `还差${7 - s.streak}天`
  },
  {
    key: 's21', icon: '⚡', name: '打卡21天', desc: '连续记账满 21 天',
    test: (s) => s.streak >= 21,
    progress: (s) => s.streak >= 21 ? '' : `还差${21 - s.streak}天`
  },
  {
    key: 's100', icon: '👑', name: '打卡100天', desc: '连续记账满 100 天',
    test: (s) => s.streak >= 100,
    progress: (s) => s.streak >= 100 ? '' : `还差${100 - s.streak}天`
  },
  {
    key: 'guard', icon: '💰', name: '预算守护', desc: '本月守住预算',
    test: (s) => s.budget > 0 && s.monthTotal <= s.budget && s.monthCount >= 5,
    progress: (s) => {
      if (!s.budget) return '未设预算';
      if (s.monthTotal > s.budget) return '已超预算';
      if (s.monthCount < 5) return `还差${5 - s.monthCount}笔`;
      return '守住了';
    }
  },
  {
    key: 'saver', icon: '🏆', name: '省钱达人', desc: '本月已省预算 30%+',
    test: (s) => {
      if (!(s.budget > 0 && s.monthTotal <= s.budget)) return false;
      const remain = s.budget - s.monthTotal;
      return Math.round((remain / s.budget) * 100) >= 30;
    },
    progress: (s) => {
      if (!s.budget) return '未设预算';
      if (s.monthTotal > s.budget) return '已超预算';
      const remain = s.budget - s.monthTotal;
      const pct = Math.round((remain / s.budget) * 100);
      return `已省${pct}%`;
    }
  }
];

function computeBadges(input) {
  const s = {
    streak: input.streak || 0,
    hasFirstBill: !!input.hasFirstBill,
    budget: input.monthlyBudget || 0,
    monthTotal: input.monthTotal || 0,
    monthCount: input.monthCount || 0
  };
  return BADGE_DEFS.map(d => ({
    key: d.key,
    icon: d.icon,
    name: d.name,
    desc: d.desc,
    unlocked: !!d.test(s),
    progress: d.progress(s)
  }));
}

module.exports = { computeBadges, BADGE_DEFS };
