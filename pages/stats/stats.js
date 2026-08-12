const { getStats } = require('../../utils/db.js');
const { formatYuan } = require('../../utils/format.js');
const { BUILTIN_CATEGORIES } = require('../../constants/categories.js');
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
  onShow() { this.applyViewer(); this.refresh().catch(() => {}); },
  applyViewer() {
    const v = app.globalData.viewer || null;
    this.setData({ viewer: v });
    wx.setNavigationBarTitle({ title: v ? ('薄荷账（' + (v.nickName || '微信用户') + '）') : '薄荷账（我）' });
  },
  backToMe() {
    app.globalData.viewer = null;
    this.applyViewer();
    this.refresh().catch(() => {});
  },
  switchRange(e) { this.setData({ range: e.currentTarget.dataset.r }, () => this.refresh().catch(() => {})); },
  prev() { this.shift(-1); },
  next() { this.shift(1); },
  shift(d) {
    const c = new Date(this.data.cursor);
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
  }
});
