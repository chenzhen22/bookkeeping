const { getStats, wxacode, callCloud } = require('../../utils/db.js');
const { computeInsight } = require('../../utils/insight.js');
const { formatYuan } = require('../../utils/format.js');
const { computeBudget } = require('../../utils/budget.js');
const { startOfDay } = require('../../utils/date.js');
const { BUILTIN_CATEGORIES } = require('../../constants/categories.js');
const { refreshMsgBadge } = require('../../utils/msg-badge.js');
const { track } = require('../../utils/track.js');
const app = getApp();
const catMeta = {};
BUILTIN_CATEGORIES.forEach(c => { catMeta[c.key] = c; });

const RING_COLORS = ['#3eb575', '#8fd3a8', '#cfe9d9', '#a8d5c0', '#e8f7ef', '#bfe3cf', '#d9efe2', '#eef2f5'];
const TITLE_MAP = { day: '薄荷账 · 今日支出报告', month: '薄荷账 · 月度支出报告', year: '薄荷账 · 年度支出报告' };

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
    viewer: null,           // null=看自己
    insight: null,         // 环比洞察
    budgetCard: null        // 月度预算卡（未设置预算为 null）
  },
  onLoad() { this.applyViewer(); this.refresh().catch(() => {}); },
  onShow() { this.applyViewer(); this.refresh().catch(() => {}); this.ensureUser(); refreshMsgBadge(); },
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
    this._rawBills = bills; // 日報海报需要原始账单（按金额取 Top5 明细）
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
    // 环比洞察：仅月视图且自己看时，拉上月对比（把数据展示升级为洞察）
    let insight = null;
    if (this.data.range === 'month' && !v && total > 0) {
      try {
        const prevCursor = shiftMonth(new Date(this.data.cursor), -1);
        const pr = await getStats('month', prevCursor, v && v.openid);
        if (pr && pr.ok) {
          const catNameMap = {};
          BUILTIN_CATEGORIES.forEach(c => { catNameMap[c.key] = c.name; });
          insight = computeInsight(
            { total, byCategory: res.byCategory || [] },
            { total: pr.total || 0, byCategory: pr.byCategory || [] },
            catNameMap
          );
        }
      } catch (e) { console.error('[stats] insight', e); }
    }
    this.setData({ insight: insight || null });
    this._applyBudgetCard();
  },
  // 确保拿到 userInfo（含 monthlyBudget）。app.js 启动会 login，这里兜底补一次
  ensureUser() {
    if (app.globalData.userInfo) { this._applyBudgetCard(); return; }
    callCloud('login').then(r => {
      if (r && r.user) { app.globalData.userInfo = r.user; this._applyBudgetCard(); }
    }).catch(() => {});
  },
  // 月视图 + 自己看 + 已设预算时，计算预算卡数据
  _applyBudgetCard() {
    const u = app.globalData.userInfo || {};
    const budget = u.monthlyBudget || 0;
    if (this.data.range !== 'month' || this.data.viewer || !budget) {
      this.setData({ budgetCard: null });
      return;
    }
    const spent = this.data.totalCents || 0;
    const r = computeBudget(budget, spent);
    this.setData({
      budgetCard: {
        budgetLabel: formatYuan(budget),
        spentLabel: formatYuan(spent),
        percent: r.percentClamped,
        overspent: r.overspent,
        remainLabel: r.overspent ? '' : formatYuan(r.remainingCents),
        overLabel: r.overspent ? formatYuan(Math.abs(r.remainingCents)) : ''
      }
    });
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
    track('share_click', { page: 'stats' });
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
  },

  // ===== 海报：Canvas 绘制 → 导出图片 → 分发（支持 day/month/year）=====
  async makePoster(e) {
    const mode = (e && e.currentTarget && e.currentTarget.dataset && e.currentTarget.dataset.mode) || this.data.range;
    if (this.data.viewer) return;
    if (this.data.count === 0) return;
    if (!['day', 'month', 'year'].includes(mode)) return;
    wx.showLoading({ title: '生成海报…', mask: true });
    try {
      const qrPath = await this.getQrImagePath();
      await this.drawPoster(mode, qrPath);
      const snap = await new Promise((resolve, reject) =>
        wx.canvasToTempFilePath({ canvas: this._posterCanvas, success: resolve, fail: reject }));
      wx.hideLoading();
      if (!qrPath) wx.showToast({ title: '小程序码获取失败，海报暂无码', icon: 'none', duration: 2500 });
      this.distributePoster(snap.tempFilePath);
    } catch (err) {
      wx.hideLoading();
      console.error('[stats] makePoster', err);
      wx.showToast({ title: '海报生成失败', icon: 'none' });
    }
  },
  // 分发：提供「转发给好友」(需小程序认证) 与「保存到相册」(始终可用) 两条路径
  distributePoster(path) {
    wx.showActionSheet({
      itemList: ['转发给好友', '保存到相册'],
      success: (res) => {
        if (res.tapIndex === 0) this.sharePosterImage(path);
        else this.savePosterToAlbum(path);
      },
      fail: () => this.savePosterToAlbum(path)
    });
  },
  sharePosterImage(path) {
    wx.showShareImageMenu({
      path,
      success: () => track('share_click', { page: 'poster' }),
      fail: (err) => {
        const msg = (err && err.errMsg) || '';
        // 未认证 / 低版本不支持 → 退化为保存到相册并提示
        if (!/cancel/i.test(msg)) {
          this.savePosterToAlbum(path);
          wx.showToast({ title: '已保存到相册，去微信发给好友即可', icon: 'none', duration: 2500 });
        }
      }
    });
  },
  savePosterToAlbum(path) {
    wx.saveImageToPhotosAlbum({
      filePath: path,
      success: () => wx.showToast({ title: '已保存到相册，去微信发给好友', icon: 'none', duration: 2500 }),
      fail: (err) => {
        const msg = (err && err.errMsg) || '';
        if (/auth|deny|authorize/i.test(msg)) {
          wx.showModal({ title: '需要相册权限', content: '请在右上角「…」→ 设置 中允许保存图片到相册', showCancel: false });
        } else {
          wx.showToast({ title: '未保存', icon: 'none' });
        }
      }
    });
  },
  // 小程序码：云函数生成（带缓存），失败返回空串让海报退化为文字落款
  async getQrImagePath() {
    if (this._qrPath) return this._qrPath;
    try {
      const r = await wxacode();
      if (!r || !r.ok || !r.fileID) {
        console.error('[stats] wxacode 云函数返回失败：', r && r.error);
        return '';
      }
      const dl = await new Promise((resolve, reject) =>
        wx.cloud.downloadFile({ fileID: r.fileID, success: resolve, fail: reject }));
      this._qrPath = dl.tempFilePath;
      return this._qrPath;
    } catch (e) {
      console.error('[stats] 小程序码获取失败，海报用文字落款', e);
      return '';
    }
  },
  drawPoster(mode, qrPath) {
    const W = 600;
    const H = mode === 'year' ? 1340 : 1000;
    return new Promise((resolve, reject) => {
      wx.createSelectorQuery()
        .select('#posterCanvas')
        .fields({ node: true })
        .exec(res => {
          const node = res && res[0] && res[0].node;
          if (!node) { reject(new Error('canvas 节点未找到')); return; }
          this._posterCanvas = node;
          const win = wx.getWindowInfo ? wx.getWindowInfo() : wx.getSystemInfoSync();
          const dpr = (win && win.pixelRatio) || 2;
          node.width = W * dpr;
          node.height = H * dpr;
          const ctx = node.getContext('2d');
          ctx.scale(dpr, dpr);
          // 必须先挂 resolve 再绘制：无码降级路径会在 paintPoster 内同步调 done()
          this._posterResolve = resolve;
          try {
            this.paintPoster(ctx, mode, qrPath, H);
          } catch (e) {
            console.error('[stats] paintPoster 异常', e);
            this._posterResolve = null;
            reject(e);
          }
        });
    });
  },
  paintPoster(ctx, mode, qrPath, H) {
    const done = () => { if (this._posterResolve) { this._posterResolve(); this._posterResolve = null; } };
    const d = this.data;
    const W = 600;
    const isYear = mode === 'year';

    // 背景 + 顶部色块
    ctx.fillStyle = '#f3f6f9'; ctx.fillRect(0, 0, W, H);
    ctx.fillStyle = '#3eb575'; ctx.fillRect(0, 0, W, 190);
    ctx.fillStyle = 'rgba(255,255,255,.85)'; ctx.font = '15px sans-serif';
    ctx.fillText(TITLE_MAP[mode] || '薄荷账 · 支出报告', 40, 70);
    ctx.fillStyle = '#ffffff'; ctx.font = 'bold 34px sans-serif';
    ctx.fillText(d.dateLabel || '', 40, 120);

    // 白色主卡片
    const cardH = isYear ? 760 : 540;
    this.roundRect(ctx, 30, 220, 540, cardH, 16);
    ctx.fillStyle = '#ffffff'; ctx.fill();

    // 总支出
    ctx.fillStyle = '#9aa5b1'; ctx.font = '14px sans-serif';
    ctx.fillText('总支出', 60, 280);
    ctx.fillStyle = '#1a2b33'; ctx.font = 'bold 44px sans-serif';
    ctx.fillText('¥ ' + (d.totalLabel || '0.00'), 60, 336);
    ctx.fillStyle = '#9aa5b1'; ctx.font = '14px sans-serif';
    if (isYear) {
      const avg = Math.round((d.totalCents || 0) / 12);
      ctx.fillText(`共 ${d.count || 0} 笔 · 月均 ¥${formatYuan(avg)}`, 60, 372);
    } else {
      ctx.fillText(`共 ${d.count || 0} 笔`, 60, 372);
    }
    ctx.strokeStyle = '#f0f3f6'; ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(60, 398); ctx.lineTo(540, 398); ctx.stroke();

    if (mode === 'day') {
      // 今日明细 Top5（按金额）
      const rows = (this._rawBills || []).slice().sort((a, b) => b.amount - a.amount).slice(0, 5)
        .map(b => ({ name: b.note || (catMeta[b.category] || {}).name || '支出', amountLabel: formatYuan(b.amount) }));
      ctx.fillStyle = '#1a2b33'; ctx.font = 'bold 16px sans-serif';
      ctx.fillText('今日明细 Top5', 60, 436);
      if (!rows.length) { ctx.fillStyle = '#9aa5b1'; ctx.font = '13px sans-serif'; ctx.fillText('今日暂无记录', 60, 470); }
      rows.forEach((r, i) => {
        const y = 474 + i * 52;
        ctx.fillStyle = '#1a2b33'; ctx.font = '14px sans-serif';
        ctx.fillText(this.clipText(r.name, 16), 60, y);
        ctx.fillStyle = '#9aa5b1'; ctx.textAlign = 'right';
        ctx.fillText('¥' + r.amountLabel, 540, y); ctx.textAlign = 'left';
      });
      this.paintPosterBottom(ctx, qrPath, done, H);
    } else {
      const rows = (d.legend || []).slice(0, 5);
      ctx.fillStyle = '#1a2b33'; ctx.font = 'bold 16px sans-serif';
      ctx.fillText(isYear ? '年度支出构成 Top5' : '支出构成', 60, 436);
      if (!rows.length) { ctx.fillStyle = '#9aa5b1'; ctx.font = '13px sans-serif'; ctx.fillText('本期暂无分类数据', 60, 470); }
      rows.forEach((r, i) => {
        const y = 474 + i * 52;
        ctx.fillStyle = r.color; ctx.fillRect(60, y - 11, 12, 12);
        ctx.fillStyle = '#1a2b33'; ctx.font = '14px sans-serif';
        ctx.fillText(r.name, 84, y);
        ctx.fillStyle = '#9aa5b1'; ctx.textAlign = 'right';
        ctx.fillText(`¥${r.amountLabel} · ${r.percent}%`, 540, y); ctx.textAlign = 'left';
        ctx.fillStyle = '#eef2f5'; ctx.fillRect(60, y + 12, 480, 6);
        ctx.fillStyle = r.color; ctx.fillRect(60, y + 12, Math.max(6, 480 * (r.percent / 100)), 6);
      });
      if (isYear) {
        // 每月支出迷你柱图
        const by = 760;
        ctx.fillStyle = '#1a2b33'; ctx.font = 'bold 16px sans-serif';
        ctx.fillText('每月支出', 60, by - 18);
        const bars = d.barData || [];
        const maxV = Math.max(1, ...bars.map(b => b.amount));
        const bw = 540 / 12;
        bars.forEach((b, i) => {
          const h = Math.max(2, (b.amount / maxV) * 120);
          ctx.fillStyle = '#3eb575'; ctx.fillRect(60 + i * bw + 4, by + 120 - h, bw - 8, h);
          ctx.fillStyle = '#9aa5b1'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center';
          ctx.fillText(String(i + 1), 60 + i * bw + bw / 2, by + 138); ctx.textAlign = 'left';
        });
      }
      this.paintPosterBottom(ctx, qrPath, done, H);
    }
  },
  paintPosterBottom(ctx, qrPath, done, H) {
    const y0 = H - 200;
    if (qrPath) {
      const img = this._posterCanvas.createImage();
      img.onload = () => {
        ctx.drawImage(img, 60, y0, 150, 150);
        ctx.fillStyle = '#1a2b33'; ctx.font = 'bold 18px sans-serif';
        ctx.fillText('微信扫码，一起记账', 240, y0 + 60);
        ctx.fillStyle = '#9aa5b1'; ctx.font = '13px sans-serif';
        ctx.fillText('薄荷账 · 清爽极简的随手记账', 240, y0 + 92);
        done();
      };
      img.onerror = () => this.paintPosterFallback(ctx, done, H);
      img.src = qrPath;
    } else {
      this.paintPosterFallback(ctx, done, H);
    }
  },
  paintPosterFallback(ctx, done, H) {
    const y0 = H - 200;
    ctx.fillStyle = '#3eb575'; ctx.font = 'bold 30px sans-serif';
    ctx.fillText('薄荷账', 60, y0 + 70);
    ctx.fillStyle = '#9aa5b1'; ctx.font = '14px sans-serif';
    ctx.fillText('清爽极简的随手记账', 60, y0 + 104);
    done();
  },
  clipText(s, n) { return (s || '').length > n ? (s || '').slice(0, n) + '…' : (s || ''); },
  roundRect(ctx, x, y, w, h, r) {
    ctx.beginPath();
    ctx.moveTo(x + r, y);
    ctx.arcTo(x + w, y, x + w, y + h, r);
    ctx.arcTo(x + w, y + h, x, y + h, r);
    ctx.arcTo(x, y + h, x, y, r);
    ctx.arcTo(x, y, x + w, y, r);
    ctx.closePath();
  }
});

// 本地辅助：把日期整体平移（与 utils/date 的 shiftMonth 同义，避免重复依赖）
function shiftMonth(d, n) {
  const r = new Date(d);
  r.setMonth(r.getMonth() + n);
  return r;
}
