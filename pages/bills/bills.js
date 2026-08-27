const { getBillsRange, saveBill, deleteBill } = require('../../utils/db.js');
const { getMonthRange, shiftMonth } = require('../../utils/date.js');
const { formatYuan, formatMonthLabel } = require('../../utils/format.js');
const { BUILTIN_CATEGORIES } = require('../../constants/categories.js');
const { refreshMsgBadge } = require('../../utils/msg-badge.js');
const app = getApp();

const catMeta = {};
BUILTIN_CATEGORIES.forEach(c => { catMeta[c.key] = { name: c.name, icon: c.icon }; });

Page({
  data: {
    cursor: Date.now(),    // 当前查看月份的时间戳(ms)；用时间戳避免 Date 经 setData 序列化丢类型
    monthLabel: '',
    monthTotal: 0,
    monthTotalLabel: '0.00',
    monthCount: 0,
    groups: [],             // [{dateLabel, dayTotal, dayTotalLabel, items:[bill]}]
    cardVisible: false,
    editBill: null,
    categories: BUILTIN_CATEGORIES,
    catMeta,
    viewer: null           // null=看自己；{openid,nickName}=看被关注者
  },
  onLoad() { this.applyViewer(); this.refresh().catch(() => {}); },
  onShow() {
    this.applyViewer();
    this.refresh().catch(() => {});
    refreshMsgBadge();
  },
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
  async refresh() {
    const v = this.data.viewer;
    const { start, end } = getMonthRange(new Date(this.data.cursor));
    let res;
    try { res = await getBillsRange(start, end, v && v.openid); }
    catch (e) { console.error('[refresh] getBills 拒绝', e); wx.showToast({ title: '加载失败', icon: 'none' }); return; }
    if (!res || !res.ok) { console.error('[refresh] getBills 非ok', res); wx.showToast({ title: (res && res.error) || '加载失败', icon: 'none' }); this.setData({ groups: [], monthTotal: 0, monthTotalLabel: '0.00', monthCount: 0 }); return; }
    const bills = res.bills || [];
    // 分组
    const map = {};
    const order = [];
    bills.forEach(b => {
      const d = new Date(b.date);
      const key = `${d.getMonth() + 1}月${d.getDate()}日`;
      if (!map[key]) { map[key] = { dateLabel: key, dayTotal: 0, dayTotalLabel: '0.00', items: [] }; order.push(key); }
      map[key].dayTotal += b.amount;
      map[key].dayTotalLabel = formatYuan(map[key].dayTotal);
      map[key].items.push(b);
    });
    const groups = order.map(k => map[k]);
    const monthTotal = bills.reduce((s, b) => s + b.amount, 0);
    this.setData({
      monthLabel: formatMonthLabel(new Date(this.data.cursor)),
      monthTotal,
      monthTotalLabel: formatYuan(monthTotal),
      monthCount: bills.length,
      groups,
      cardVisible: false
    });
  },
  prevMonth() { this.setData({ cursor: shiftMonth(new Date(this.data.cursor), -1).getTime() }, () => this.refresh().catch(() => {})); },
  nextMonth() {
    // 不能查看晚于本月（今天所在月）的账单
    const cur = new Date(this.data.cursor);
    const today = new Date();
    const sameYM = cur.getFullYear() === today.getFullYear() && cur.getMonth() === today.getMonth();
    const after = cur.getFullYear() > today.getFullYear()
      || (cur.getFullYear() === today.getFullYear() && cur.getMonth() > today.getMonth());
    if (sameYM || after) return;
    this.setData({ cursor: shiftMonth(cur, 1).getTime() }, () => this.refresh().catch(() => {}));
  },
  openCard() { this.setData({ editBill: null, cardVisible: true }); },
  closeCard() { this.setData({ cardVisible: false }); },
  async onSave(e) {
    const p = e.detail;
    console.log('[bills] onSave', p);
    const card = this.selectComponent('#billCard');
    try {
      const r = await saveBill(p);
      console.log('[bills] saveBill result', r);
      if (!r || !r.ok) { wx.showToast({ title: (r && r.error) || '保存失败', icon: 'none' }); if (card) card.saveDone(); return; }
      if (p.again) {
        wx.showToast({ title: '已记一笔', icon: 'none' });
        if (card) card.saveDone();
        this.refresh().catch(() => {});
      } else {
        this.setData({ cardVisible: false });
        if (card) card.saveDone();
        this.refresh().catch(() => {});
      }
    } catch (err) { wx.showToast({ title: '保存失败', icon: 'none' }); if (card) card.saveDone(); }
  },
  onItemEdit(e) {
    const bill = e.detail.bill;
    this.setData({ editBill: bill, cardVisible: true });
  },
  onItemDelete(e) {
    // 左滑删除：直接复用确认删除流程
    this.confirmDelete(e.detail.bill);
  },
  confirmDelete(bill) {
    wx.showModal({
      title: '删除', content: '删除这笔账单？',
      success: async m => {
        if (!m.confirm) return;
        try {
          const r = await deleteBill(bill._id);
          if (r.ok) this.refresh().catch(() => {});
          else wx.showToast({ title: '删除失败', icon: 'none' });
        } catch (e) { wx.showToast({ title: '删除失败', icon: 'none' }); }
      }
    });
  }
});
