const { getStats, wxacode } = require('../../utils/db.js');
const { computeInsight } = require('../../utils/insight.js');
const { formatYuan } = require('../../utils/format.js');
const { startOfDay } = require('../../utils/date.js');
const { BUILTIN_CATEGORIES } = require('../../constants/categories.js');
const { refreshMsgBadge } = require('../../utils/msg-badge.js');
const { track } = require('../../utils/track.js');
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

  // ===== 月报海报：Canvas 绘制 → 导出图片 → 分发 =====
  async makePoster() {
    if (this.data.viewer || this.data.range !== 'month' || !this.data.count) return;
    wx.showLoading({ title: '生成海报…', mask: true });
    try {
      const qrPath = await this.getQrImagePath();
      await this.drawPoster(qrPath);
      const snap = await new Promise((resolve, reject) =>
        wx.canvasToTempFilePath({ canvas: this._posterCanvas, success: resolve, fail: reject }));
      wx.hideLoading();
      if (!qrPath) {
        // 码没拿到（云函数未部署/未授权 openapi）→ 仍出海报但提示原因
        wx.showToast({ title: '小程序码获取失败，海报暂无码', icon: 'none', duration: 2500 });
      }
      wx.showShareImageMenu({
        path: snap.tempFilePath,
        success: () => track('share_click', { page: 'poster' }),
        fail: (err) => {
          const msg = (err && err.errMsg) || '';
          // 用户主动取消分享不处理；仅低版本基础库不支持分享菜单时降级保存相册
          if (/fail/.test(msg) && !/cancel/i.test(msg)) this.savePosterToAlbum(snap.tempFilePath);
        }
      });
    } catch (e) {
      wx.hideLoading();
      console.error('[stats] makePoster', e);
      wx.showToast({ title: '海报生成失败', icon: 'none' });
    }
  },
  savePosterToAlbum(path) {
    wx.saveImageToPhotosAlbum({
      filePath: path,
      success: () => wx.showToast({ title: '已保存到相册', icon: 'success' }),
      fail: () => wx.showToast({ title: '未保存', icon: 'none' })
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
  drawPoster(qrPath) {
    const W = 600, H = 1000;
    const d = this.data;
    const rows = (d.legend || []).slice(0, 5); // 支出构成只取前 5 类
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
            this.paintPoster(ctx, W, H, d, rows, qrPath);
          } catch (e) {
            console.error('[stats] paintPoster 异常', e);
            this._posterResolve = null;
            reject(e);
          }
        });
    });
  },
  paintPoster(ctx, W, H, d, rows, qrPath) {
    const done = () => { if (this._posterResolve) { this._posterResolve(); this._posterResolve = null; } };
    // 背景
    ctx.fillStyle = '#f3f6f9';
    ctx.fillRect(0, 0, W, H);
    // 顶部色块
    ctx.fillStyle = '#3eb575';
    ctx.fillRect(0, 0, W, 190);
    ctx.fillStyle = 'rgba(255,255,255,.85)';
    ctx.font = '15px sans-serif';
    ctx.fillText('薄荷账 · 月度支出报告', 40, 70);
    ctx.fillStyle = '#ffffff';
    ctx.font = 'bold 34px sans-serif';
    ctx.fillText(d.dateLabel || '', 40, 120);
    // 白色主卡片
    this.roundRect(ctx, 30, 220, 540, 540, 16);
    ctx.fillStyle = '#ffffff';
    ctx.fill();
    // 总支出
    ctx.fillStyle = '#9aa5b1';
    ctx.font = '14px sans-serif';
    ctx.fillText('当期总支出', 60, 280);
    ctx.fillStyle = '#1a2b33';
    ctx.font = 'bold 44px sans-serif';
    ctx.fillText('¥ ' + (d.totalLabel || '0.00'), 60, 336);
    ctx.fillStyle = '#9aa5b1';
    ctx.font = '14px sans-serif';
    ctx.fillText(`共 ${d.count || 0} 笔`, 60, 372);
    ctx.strokeStyle = '#f0f3f6';
    ctx.lineWidth = 1;
    ctx.beginPath(); ctx.moveTo(60, 398); ctx.lineTo(540, 398); ctx.stroke();
    // 支出构成
    ctx.fillStyle = '#1a2b33';
    ctx.font = 'bold 16px sans-serif';
    ctx.fillText('支出构成', 60, 436);
    if (!rows.length) {
      ctx.fillStyle = '#9aa5b1';
      ctx.font = '13px sans-serif';
      ctx.fillText('本期暂无分类数据', 60, 470);
    }
    rows.forEach((r, i) => {
      const y = 474 + i * 52;
      ctx.fillStyle = r.color;
      ctx.fillRect(60, y - 11, 12, 12);
      ctx.fillStyle = '#1a2b33';
      ctx.font = '14px sans-serif';
      ctx.fillText(r.name, 84, y);
      ctx.fillStyle = '#9aa5b1';
      ctx.textAlign = 'right';
      ctx.fillText(`¥${r.amountLabel} · ${r.percent}%`, 540, y);
      ctx.textAlign = 'left';
      // 占比条
      ctx.fillStyle = '#eef2f5';
      ctx.fillRect(60, y + 12, 480, 6);
      ctx.fillStyle = r.color;
      ctx.fillRect(60, y + 12, Math.max(6, 480 * (r.percent / 100)), 6);
    });
    // 底部：小程序码或文字落款
    if (qrPath) {
      const img = this._posterCanvas.createImage();
      img.onload = () => {
        ctx.drawImage(img, 60, 796, 160, 160);
        ctx.fillStyle = '#1a2b33';
        ctx.font = 'bold 18px sans-serif';
        ctx.fillText('微信扫码，一起记账', 250, 862);
        ctx.fillStyle = '#9aa5b1';
        ctx.font = '13px sans-serif';
        ctx.fillText('薄荷账 · 清爽极简的随手记账', 250, 892);
        done();
      };
      img.onerror = () => {
        this.paintPosterFallback(ctx, done);
      };
      img.src = qrPath;
    } else {
      this.paintPosterFallback(ctx, done);
    }
  },
  paintPosterFallback(ctx, done) {
    ctx.fillStyle = '#3eb575';
    ctx.font = 'bold 30px sans-serif';
    ctx.fillText('薄荷账', 60, 858);
    ctx.fillStyle = '#9aa5b1';
    ctx.font = '14px sans-serif';
    ctx.fillText('清爽极简的随手记账', 60, 892);
    done();
  },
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
