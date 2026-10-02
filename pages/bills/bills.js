const { getBillsRange, saveBill, deleteBill, getStreak, subscribeReminder, callCloud } = require('../../utils/db.js');
const { computeBudget, budgetKeyFor } = require('../../utils/budget.js');
const { TEMPLATE_ID } = require('../../constants/subscribe.js');
const { getMonthRange, shiftMonth, getWeekPartRange, getPrevWeekPartRange, daysPassedInWeek, startOfDay, endOfDay } = require('../../utils/date.js');
const { computeWeekly } = require('../../utils/weekly.js');
const { extractTemplates } = require('../../utils/templates.js');
const { formatYuan, formatMonthLabel } = require('../../utils/format.js');
const { BUILTIN_CATEGORIES } = require('../../constants/categories.js');
const { refreshMsgBadge } = require('../../utils/msg-badge.js');
const { track } = require('../../utils/track.js');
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
    viewer: null,          // null=看自己；{openid,nickName}=看被关注者
    showGuide: false,      // 首访引导横幅（本地标记，只出现一次）
    streak: 0,             // 连续记账天数（getStreak）
    remindQuota: 0,        // 剩余每日提醒推送额度（订阅授权次数）
    budgetBar: null,       // 顶部预算进度条数据（未设置预算为 null）
    weekly: null,          // 本周小结卡片数据（看他人/无数据时为 null）
    templates: []          // 记账快捷模板（智能提取的高频金额+分类组合）
  },
  onLoad() {
    this.applyViewer();
    this.refresh().catch(() => {});
    this.initGuide();
  },
  onShow() {
    this.applyViewer();
    this.refresh().catch(() => {});
    this.loadStreak();
    this.ensureUser();
    refreshMsgBadge();
  },
  async loadStreak() {
    if (this.data.viewer) return;
    try {
      const r = await getStreak();
      if (r && r.ok) this.setData({ streak: r.streak || 0, remindQuota: r.remindQuota || 0 });
    } catch (e) { console.error('[bills] getStreak', e); }
  },
  // 新用户激活埋点：本机首次记账成功只报一次
  markFirstBill() {
    try {
      if (wx.getStorageSync('bohe_tracked_first_bill')) return;
      wx.setStorageSync('bohe_tracked_first_bill', 1);
      track('first_bill_success');
    } catch (e) { /* 静默 */ }
  },
  // 记账成功后择机请求订阅授权：3 天最多问一次、还有额度时不问、看他人时不问
  maybeAskSubscribe() {
    if (this.data.viewer) return;
    try {
      const now = Date.now();
      const last = wx.getStorageSync('bohe_ask_remind_at') || 0;
      if (now - last < 3 * 86400000) return;
      if ((this.data.remindQuota || 0) > 0) return;
      wx.setStorageSync('bohe_ask_remind_at', now);
      wx.requestSubscribeMessage({
        tmplIds: [TEMPLATE_ID],
        success: (res) => {
          if (res && res[TEMPLATE_ID] === 'accept') {
            track('reminder_subscribed');
            subscribeReminder().then(r => {
              if (r && r.ok) this.setData({ remindQuota: r.remindQuota || 0 });
            }).catch(() => {});
          }
        }
      });
    } catch (e) { console.error('[bills] maybeAskSubscribe', e); }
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
  // 首访引导：本地没打过标记就显示横幅，点「记第一笔」直达记账卡片
  initGuide() {
    try {
      if (!wx.getStorageSync('bohe_guide_seen')) this.setData({ showGuide: true });
    } catch (e) { console.error('[bills] initGuide', e); }
  },
  dismissGuide() {
    this.setData({ showGuide: false });
    try { wx.setStorageSync('bohe_guide_seen', 1); } catch (e) {}
  },
  guideStart() {
    this.dismissGuide();
    this.openCard();
  },
  // 转发给好友：带场景钩子，落地账单页（看他人时分享关注玩法）
  onShareAppMessage() {
    track('share_click', { page: 'bills' });
    const { monthCount, monthLabel, viewer } = this.data;
    if (viewer) return { title: `我用薄荷账看「${viewer.nickName}」的账单，好友间也能这样玩`, path: '/pages/bills/bills' };
    if (monthCount > 0) return { title: `我${monthLabel}在薄荷账记了${monthCount}笔账，你也来试试`, path: '/pages/bills/bills' };
    return { title: '薄荷账 · 清爽极简的随手记账', path: '/pages/bills/bills' };
  },
  // 分享到朋友圈
  onShareTimeline() {
    return { title: '薄荷账 · 清爽极简的随手记账', query: '' };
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
    this._applyBudgetBar();
    if (v) { this.setData({ weekly: null, templates: [] }); }
    else { this._loadWeekly().catch(() => {}); this._loadTemplates().catch(() => {}); }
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
  goSearch() { wx.navigateTo({ url: '/pages/search/search' }); },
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
      } else {
        this.setData({ cardVisible: false });
        if (card) card.saveDone();
      }
      this.loadStreak();
      this.markFirstBill();
      this.maybeAskSubscribe();
      await this.refresh();
      this._checkOverspend();
    } catch (err) { wx.showToast({ title: '保存失败', icon: 'none' }); if (card) card.saveDone(); }
  },
  // 确保拿到 userInfo（含 monthlyBudget）。app.js 启动会 login，这里兜底补一次
  ensureUser() {
    if (app.globalData.userInfo) { this._applyBudgetBar(); return; }
    callCloud('login').then(r => {
      if (r && r.user) { app.globalData.userInfo = r.user; this._applyBudgetBar(); }
    }).catch(() => {});
  },
  // 依据本月已花与预算，计算顶部预算条数据
  _applyBudgetBar() {
    const u = app.globalData.userInfo || {};
    const budget = u.monthlyBudget || 0;
    if (!budget || this.data.viewer) { this.setData({ budgetBar: null }); return; }
    const spent = this.data.monthTotal || 0;
    const r = computeBudget(budget, spent);
    this.setData({
      budgetBar: {
        budgetLabel: formatYuan(budget),
        spentLabel: formatYuan(spent),
        percent: r.percentClamped,
        overspent: r.overspent,
        remainLabel: r.overspent ? '' : formatYuan(r.remainingCents),
        overLabel: r.overspent ? formatYuan(Math.abs(r.remainingCents)) : ''
      }
    });
  },
  // 拉取本周至今与上周同期支出，计算「本周小结」卡片
  async _loadWeekly() {
    const today = new Date();
    try {
      const [wc, wp] = await Promise.all([
        getBillsRange(getWeekPartRange(today).start, getWeekPartRange(today).end),
        getBillsRange(getPrevWeekPartRange(today).start, getPrevWeekPartRange(today).end)
      ]);
      const sum = (r) => (r && r.ok && r.bills) ? r.bills.reduce((s, b) => s + (b.amount || 0), 0) : 0;
      this.setData({
        weekly: computeWeekly(sum(wc), sum(wp), daysPassedInWeek(today))
      });
    } catch (e) {
      console.error('[bills] _loadWeekly', e);
      this.setData({ weekly: null });
    }
  },
  // 智能记账模板：从近 30 天账单提取高频(金额+分类)组合，零配置
  async _loadTemplates() {
    if (this.data.viewer) { this.setData({ templates: [] }); return; }
    try {
      const end = endOfDay(new Date());
      const start = startOfDay(new Date());
      start.setDate(start.getDate() - 30);
      const r = await getBillsRange(start, end);
      const bills = (r && r.ok) ? (r.bills || []) : [];
      const list = extractTemplates(bills, 3).map(t => ({
        amount: t.amount,
        category: t.category,
        count: t.count,
        catName: (catMeta[t.category] && catMeta[t.category].name) || t.category,
        amountLabel: formatYuan(t.amount)
      }));
      this.setData({ templates: list });
    } catch (e) {
      console.error('[bills] _loadTemplates', e);
      this.setData({ templates: [] });
    }
  },
  // 记账保存后检测：本月首次超支时弹一次提醒（按 YYYY-MM 去重，避免重复轰炸）
  _checkOverspend() {
    if (this.data.viewer) return;
    const u = app.globalData.userInfo || {};
    const budget = u.monthlyBudget || 0;
    if (!budget) return;
    const spent = this.data.monthTotal || 0;
    if (spent <= budget) return;
    const key = 'bohe_overspend_' + budgetKeyFor(new Date(this.data.cursor));
    if (wx.getStorageSync(key)) return;   // 本月已提醒过
    wx.setStorageSync(key, 1);
    const over = spent - budget;
    wx.showModal({
      title: '本月已超预算',
      content: `本月已花 ¥${formatYuan(spent)}，预算 ¥${formatYuan(budget)}，超出 ¥${formatYuan(over)}。去统计页看看哪类花最多？`,
      confirmText: '去统计', cancelText: '知道了',
      success: (m) => { if (m.confirm) wx.switchTab({ url: '/pages/stats/stats' }); }
    });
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
