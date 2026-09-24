const { getStats } = require('../../utils/db.js');
const { formatYuan } = require('../../utils/format.js');
const { startOfDay } = require('../../utils/date.js');
const { BUILTIN_CATEGORIES } = require('../../constants/categories.js');
const { refreshMsgBadge } = require('../../utils/msg-badge.js');
const app = getApp();
const catMeta = {};
BUILTIN_CATEGORIES.forEach(c => { catMeta[c.key] = c; });

const RING_COLORS = ['#3eb575', '#8fd3a8', '#cfe9d9', '#a8d5c0', '#e8f7ef', '#bfe3cf', '#d9efe2', '#eef2f5'];

Page({
  data: {
    range: 'month',         // day|month|year
    cursor: Date.now(),     // 时间戳(ms)，避免 Date 经 setData 序列化丢类型
    dateLabel: '',
    totalCents: 0,
    totalLabel: '0.00',
    count: 0,
    ringData: [],           // [{category, amount, meta}]
    legend: [],             // [{name, color, amountLabel, percent}]
    trendMode: 'bar',       // day=detail, month/year=bar
    barData: [],
    detailList: [],         // day 视图明细
    viewer: null            // null=看自己
  },
  onLoad() { this.applyViewer(); this.refresh().catch(() => {}); },
  onShow() { this.applyViewer(); this.refresh().catch(() => {}); refreshMsgBadge(); },
  applyViewer() {
    const v = app.globalData.viewer || null;
    this.setData({ viewer: v });
    wx.setNavigationBarTitle({ title: '薄荷账' });
  },
  backToMe() {
    app.globalData.viewer = null;
    this.applyViewer();
    this.refresh().catch(() => {});
  },
  switchRange(e) {
    // 切换日月年时，默认回到当日/当月/当年
    this.setData({ range: e.currentTarget.dataset.r, cursor: Date.now() }, () => this.refresh().catch(() => {}));
  },
  prev() { this.shift(-1); },
  next() { this.shift(1); },
  // 左右滑动切换日期：左滑(下一期)、右滑(上一期)
  onTouchStart(e) {
    const t = e.touches[0];
    this._tx = t.clientX;
    this._ty = t.clientY;
  },
  onTouchEnd(e) {
    const t = e.changedTouches[0];
    const sx = this._tx || 0;
    const sy = this._ty || 0;
    const dx = t.clientX - sx;
    const dy = t.clientY - sy;
    // 水平位移需足够且大于竖向位移才算左右滑动，避免与上下滚动冲突
    if (Math.abs(dx) < 50 || Math.abs(dx) <= Math.abs(dy)) return;
    if (dx < 0) this.next(); else this.prev();
  },
  shift(d) {
    const c = new Date(this.data.cursor);
    if (d > 0) {
      // 不能查看晚于今天的日期
      const today = new Date();
      let beyond = false;
      if (this.data.range === 'day') {
        beyond = c.getTime() >= startOfDay(today).getTime(); // 已是今天或更晚
      } else if (this.data.range === 'month') {
        beyond = c.getFullYear() > today.getFullYear()
          || (c.getFullYear() === today.getFullYear() && c.getMonth() >= today.getMonth());
      } else {
        beyond = c.getFullYear() >= today.getFullYear();
      }
      if (beyond) return;
    }
    if (this.data.range === 'day') c.setDate(c.getDate() + d);
    else if (this.data.range === 'month') c.setMonth(c.getMonth() + d);
    else c.setFullYear(c.getFullYear() + d);
    this.setData({ cursor: c.getTime() }, () => this.refresh().catch(() => {}));
  },
  async refresh() {
    this.setData({ dateLabel: this.labelFor() });
    const v = this.data.viewer;
    let res;
    try { res = await getStats(this.data.range, new Date(this.data.cursor), v && v.openid); }
    catch (e) { wx.showToast({ title: '加载失败', icon: 'none' }); return; }
    if (!res || !res.ok) { wx.showToast({ title: (res && res.error) || '加载失败', icon: 'none' }); return; }
    const total = res.total || 0;
    const bills = res.bills || [];
    const ringData = (res.byCategory || []).map((c, i) => ({
      category: c.category,
      amount: c.amount,
      meta: catMeta[c.category] || { name: c.category, icon: '📝' }
    }));
    const legend = ringData.map((r, i) => ({
      name: r.meta.name,
      color: RING_COLORS[i % RING_COLORS.length],
      amountLabel: formatYuan(r.amount),
      percent: total ? Math.round(r.amount / total * 100) : 0
    }));
    // 趋势本地按本地时区分桶（云函数 UTC 会把日期归到前一天）
    let trend;
    if (this.data.range === 'day') {
      trend = bills.map(b => ({ label: b.note || (catMeta[b.category] || {}).name || b.category, amount: b.amount }));
    } else if (this.data.range === 'month') {
      const d = new Date(this.data.cursor);
      const days = new Date(d.getFullYear(), d.getMonth() + 1, 0).getDate();
      trend = Array.from({ length: days }, (_, i) => ({ label: String(i + 1), amount: 0 }));
      for (const b of bills) trend[new Date(b.date).getDate() - 1].amount += b.amount;
    } else {
      trend = Array.from({ length: 12 }, (_, i) => ({ label: (i + 1) + '月', amount: 0 }));
      for (const b of bills) trend[new Date(b.date).getMonth()].amount += b.amount;
    }
    if (this.data.range === 'day') {
      this.setData({
        totalCents: total, totalLabel: formatYuan(total), count: res.count,
        ringData, legend, trendMode: 'detail',
        detailList: trend.map(t => ({ label: t.label, amountLabel: formatYuan(t.amount) })),
        barData: []
      });
    } else {
      this.setData({
        totalCents: total, totalLabel: formatYuan(total), count: res.count,
        ringData, legend, trendMode: 'bar',
        barData: trend, detailList: []
      });
    }
  },
  labelFor() {
    const d = new Date(this.data.cursor);
    if (this.data.range === 'day') {
      const p = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}/${p(d.getMonth() + 1)}/${p(d.getDate())}`;
    }
    if (this.data.range === 'month') return `${d.getFullYear()}年${d.getMonth() + 1}月`;
    return `${d.getFullYear()}年`;
  },
  // 转发给好友：月视图有数据时用金额做钩子（用户主动分享才触发）
  onShareAppMessage() {
    const { totalCents, totalLabel, dateLabel, range, viewer } = this.data;
    if (viewer) return { title: `我用薄荷账看「${viewer.nickName}」的账单，好友间也能这样玩`, path: '/pages/stats/stats' };
    if (totalCents > 0 && range === 'month') {
      return { title: `我${dateLabel}花了 ¥${totalLabel}，你猜哪类花最多？`, path: '/pages/stats/stats' };
    }
    return { title: '薄荷账 · 清爽极简的随手记账', path: '/pages/stats/stats' };
  },
  // 分享到朋友圈
  onShareTimeline() {
    return { title: '薄荷账 · 清爽极简的随手记账', query: '' };
  }
});
