const { callCloud, shareQr, requestFollow, listFollows, approveFollow, rejectFollow, setAlias, unfollow, setAllowFollow, wxacode, getStreak, getBillsRange } = require('../../utils/db.js');
const { parseToCents, formatYuan } = require('../../utils/format.js');
const { parseFollowPayload, buildFollowPath } = require('../../utils/qr.js');
const { track } = require('../../utils/track.js');
const { refreshMsgBadge } = require('../../utils/msg-badge.js');
const { getMonthRange } = require('../../utils/date.js');
const { computeBadges } = require('../../utils/badges.js');
const app = getApp();

Page({
  data: {
    user: { nickName: '', avatarUrl: '' },
    categories: [],
    incoming: [],
    following: [],
    shareVisible: false,
    qrFileID: '',
    followsVisible: false,
    nickFocus: false,
    catCollapsed: true,
    followCollapsed: true,
    inviteVisible: false,    // 邀请码弹层
    inviteQrPath: '',        // 邀请码小程序码临时路径
    sponsorVisible: false,    // 赞助弹层
    xiaozeVisible: false,      // 小泽助手弹层
    xiaozeUrl: '',             // 小泽助手链接
    budgetVisible: false,      // 月度预算设置弹层
    budgetInput: '',           // 预算输入（元）
    budgetLabel: '未设置',      // 我的页展示用
    badges: [],                // 成就徽章列表
    badgeCount: 0,             // 已解锁数
    badgeTotal: 0              // 徽章总数
  },

  onShow() {
    this.loadUser();
    this.loadCats();
    this.loadFollows();
    this._loadBadges();
    refreshMsgBadge();
  },

  async loadUser() {
    if (app.globalData.userInfo) {
      this.setData({ user: app.globalData.userInfo, budgetLabel: this._budgetLabel(app.globalData.userInfo.monthlyBudget) });
      this._maybeFocusNick();
      return;
    }
    try {
      const r = await callCloud('login');
      if (r && r.user) {
        app.globalData.userInfo = r.user;
        if (r.openid) app.globalData.myOpenid = r.openid;
        this.setData({ user: r.user, budgetLabel: this._budgetLabel(r.user.monthlyBudget) });
        this._maybeFocusNick();
      }
    } catch (e) { /* 静默：未授权不阻断 */ }
  },

  // 成就徽章：拉连续天数+本月账单，结合本地首笔标记算出徽章墙
  async _loadBadges() {
    if (!app.globalData.userInfo) {
      try { const r = await callCloud('login'); if (r && r.user) app.globalData.userInfo = r.user; } catch (e) {}
    }
    const u = app.globalData.userInfo || {};
    const budget = u.monthlyBudget || 0;
    try {
      const { start, end } = getMonthRange(new Date());
      const [sr, br] = await Promise.all([getStreak(), getBillsRange(start, end)]);
      const streak = (sr && sr.ok) ? (sr.streak || 0) : 0;
      const bills = (br && br.ok) ? (br.bills || []) : [];
      const monthTotal = bills.reduce((s, b) => s + (b.amount || 0), 0);
      const monthCount = bills.length;
      const hasFirstBill = !!wx.getStorageSync('bohe_tracked_first_bill') || monthCount > 0;
      const list = computeBadges({ streak, hasFirstBill, monthlyBudget: budget, monthTotal, monthCount });
      const count = list.filter(b => b.unlocked).length;
      this.setData({ badges: list, badgeCount: count, badgeTotal: list.length });
    } catch (e) {
      console.error('[mine] _loadBadges', e);
    }
  },

  // 邀请好友关注我：转发分享卡片直达关注确认页
  onShareAppMessage() {
    track('share_click', { page: 'mine' });
    const u = app.globalData.userInfo || {};
    const myOpenid = app.globalData.myOpenid || u._openid || '';
    const path = myOpenid ? buildFollowPath(myOpenid, u.nickName || '') : null;
    if (path) {
      return {
        title: u.nickName ? `${u.nickName} 邀你来看 ta 的记账日常` : '我在用薄荷账记账，一起来吧',
        path
      };
    }
    return { title: '薄荷账 · 清爽极简的随手记账', path: '/pages/mine/mine' };
  },

  _maybeFocusNick() {
    if (this._nickAutoFocused) return;
    if (!(this.data.user && this.data.user.nickName)) {
      this._nickAutoFocused = true;
      setTimeout(() => { this.setData({ nickFocus: true }); }, 120);
    }
  },

  loadCats() {
    const db = wx.cloud.database();
    db.collection('categories').orderBy('order', 'asc').get().then(res => {
      this.setData({ categories: res.data });
    }).catch(() => {});
  },

  toggleCats() {
    this.setData({ catCollapsed: !this.data.catCollapsed });
  },

  toggleFollow() {
    this.setData({ followCollapsed: !this.data.followCollapsed });
  },

  async loadFollows() {
    try {
      const r = await listFollows();
      if (r && r.ok) this.setData({ incoming: r.incoming, following: r.following });
    } catch (e) { /* 静默 */ }
  },

  async openShare() {
    if (!app.globalData.userInfo || !app.globalData.userInfo.nickName) {
      wx.showToast({ title: '请先在上方设置薄荷账昵称', icon: 'none' });
      return;
    }
    this.setData({ shareVisible: true, qrFileID: '' });
    try {
      const r = await shareQr();
      if (r && r.ok) this.setData({ qrFileID: r.fileID });
      else { wx.showToast({ title: (r && r.error) || '生成失败', icon: 'none' }); this.setData({ shareVisible: false }); }
    } catch (e) { wx.showToast({ title: '生成失败', icon: 'none' }); this.setData({ shareVisible: false }); }
  },
  closeShare() { this.setData({ shareVisible: false }); },

  // 生成邀请码：小程序码深链到关注页，保存到相册发送——不受「未认证禁用转发卡片」影响
  async makeInviteQr() {
    const u = app.globalData.userInfo || {};
    const myOpenid = app.globalData.myOpenid || u._openid || '';
    if (!myOpenid) { wx.showToast({ title: '请稍后重试', icon: 'none' }); return; }
    if (!u.nickName) { wx.showToast({ title: '请先在上方设置昵称', icon: 'none' }); return; }
    this.setData({ inviteVisible: true, inviteQrPath: '' });
    wx.showLoading({ title: '生成邀请码…', mask: true });
    try {
      const path = buildFollowPath(myOpenid, u.nickName);
      const r = await wxacode({ path });
      if (!r || !r.ok || !r.fileID) {
        wx.hideLoading();
        wx.showToast({ title: (r && r.error) || '生成失败', icon: 'none' });
        this.setData({ inviteVisible: false });
        return;
      }
      const dl = await new Promise((res, rej) =>
        wx.cloud.downloadFile({ fileID: r.fileID, success: res, fail: rej }));
      this.setData({ inviteQrPath: dl.tempFilePath });
      wx.hideLoading();
    } catch (e) {
      wx.hideLoading();
      wx.showToast({ title: '生成失败', icon: 'none' });
      this.setData({ inviteVisible: false });
    }
  },
  closeInvite() { this.setData({ inviteVisible: false, inviteQrPath: '' }); },
  saveInviteQr() {
    if (!this.data.inviteQrPath) return;
    wx.saveImageToPhotosAlbum({
      filePath: this.data.inviteQrPath,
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

  openSponsor() {
    track('sponsor_click', { page: 'mine' });
    this.setData({ sponsorVisible: true });
  },
  closeSponsor() { this.setData({ sponsorVisible: false }); },

  // 小泽助手：个人主体不支持 web-view，复制链接到微信/浏览器打开
  openXiaoze() {
    track('xiaoze_click', { page: 'mine' });
    this.setData({ xiaozeVisible: true, xiaozeUrl: 'https://wxyd.us.ci/api/h5.html' });
  },
  closeXiaoze() { this.setData({ xiaozeVisible: false }); },
  copyXiaoze() {
    if (!this.data.xiaozeUrl) return;
    wx.setClipboardData({
      data: this.data.xiaozeUrl,
      success: () => wx.showToast({ title: '链接已复制，去微信打开', icon: 'none' })
    });
  },

  // 月度预算：读取当前值进入设置弹层
  _budgetLabel(cents) { return (cents && cents > 0) ? '¥' + formatYuan(cents) : '未设置'; },
  openBudget() {
    const u = app.globalData.userInfo || {};
    const budget = u.monthlyBudget || 0;
    this.setData({
      budgetVisible: true,
      budgetInput: budget ? (budget / 100).toFixed(2) : '',
      budgetLabel: this._budgetLabel(budget)
    });
  },
  onBudgetInput(e) { this.setData({ budgetInput: e.detail.value }); },
  closeBudget() { this.setData({ budgetVisible: false }); },
  async saveBudget() {
    const cents = parseToCents(this.data.budgetInput);
    await this.updateUser({ monthlyBudget: cents });
    this.setData({ budgetVisible: false, budgetLabel: this._budgetLabel(cents) });
    wx.showToast({ title: cents ? '预算已设置' : '已关闭预算', icon: 'success' });
  },
  saveSponsorQr() {
    wx.getImageInfo({
      src: '/assets/sponsor-qr.jpg',
      success: (info) => {
        wx.saveImageToPhotosAlbum({
          filePath: info.path,
          success: () => wx.showToast({ title: '已保存收款码到相册', icon: 'success' }),
          fail: (err) => this._handleSaveFail(err)
        });
      },
      fail: () => wx.showToast({ title: '读取收款码失败', icon: 'none' })
    });
  },
  _handleSaveFail(err) {
    const msg = (err && err.errMsg) || '';
    if (/auth|deny|authorize/i.test(msg)) {
      wx.showModal({ title: '需要相册权限', content: '请在右上角「…」→ 设置 中允许保存图片到相册', showCancel: false });
    } else {
      wx.showToast({ title: '未保存', icon: 'none' });
    }
  },
  noop() {},

  openScan() {
    if (!app.globalData.userInfo || !app.globalData.userInfo.nickName) {
      wx.showToast({ title: '请先在上方设置薄荷账昵称', icon: 'none' });
      return;
    }
    wx.scanCode({
      onlyFromCamera: true,
      success: async (res) => {
        const targetOpenid = parseFollowPayload(res.result);
        if (!targetOpenid) { wx.showToast({ title: '不是薄荷账二维码', icon: 'none' }); return; }
        try {
          const r = await requestFollow(targetOpenid);
          if (r && r.ok) wx.showToast({ title: '已请求，待对方同意', icon: 'none' });
          else wx.showToast({ title: (r && r.error) || '请求失败', icon: 'none' });
          this.loadFollows();
        } catch (e) { wx.showToast({ title: '请求失败', icon: 'none' }); }
      },
      fail: () => {}
    });
  },

  openFollows() { this.setData({ followsVisible: true }); this.loadFollows(); },
  closeFollows() { this.setData({ followsVisible: false }); },

  async onApprove(e) {
    const r = await approveFollow(e.detail._id);
    if (r && r.ok) wx.showToast({ title: '已同意', icon: 'success' });
    else wx.showToast({ title: (r && r.error) || '失败', icon: 'none' });
    this.loadFollows();
  },
  async onReject(e) {
    const r = await rejectFollow(e.detail._id);
    if (r && r.ok) wx.showToast({ title: '已拒绝', icon: 'none' });
    else wx.showToast({ title: (r && r.error) || '失败', icon: 'none' });
    this.loadFollows();
  },
  async onAlias(e) {
    const _id = e.detail._id;
    wx.showModal({
      title: '修改备注昵称', editable: true, placeholderText: '给 Ta 起个名字',
      success: async m => {
        if (!m.confirm) return;
        const r = await setAlias(_id, m.content);
        if (r && r.ok) wx.showToast({ title: '已更新', icon: 'success' });
        else wx.showToast({ title: (r && r.error) || '失败', icon: 'none' });
        this.loadFollows();
      }
    });
  },
  async onUnfollow(e) {
    const _id = e.detail._id;
    wx.showModal({
      title: '取消关注', content: '不再查看该账单？',
      success: async m => {
        if (!m.confirm) return;
        const r = await unfollow(_id);
        if (r && r.ok) wx.showToast({ title: '已取消', icon: 'none' });
        else wx.showToast({ title: '失败', icon: 'none' });
        this.loadFollows();
      }
    });
  },
  onPick(e) {
    const f = this.data.following.find(x => x._id === e.detail._id);
    if (!f) return;
    app.globalData.viewer = { openid: f.targetOpenid, nickName: f.alias || f.targetNickName || '微信用户' };
    this.setData({ followsVisible: false });
    wx.switchTab({ url: '/pages/bills/bills' });
  },
  onMe() {
    app.globalData.viewer = null;
    this.setData({ followsVisible: false });
    wx.switchTab({ url: '/pages/bills/bills' });
  },

  onChooseAvatar(e) {
    const path = e.detail.avatarUrl;
    wx.cloud.uploadFile({
      cloudPath: 'avatars/' + Date.now() + '.png',
      filePath: path,
      success: up => this.updateUser({ avatarUrl: up.fileID }),
      fail: () => wx.showToast({ title: '头像上传失败', icon: 'none' })
    });
  },

  onNickInput(e) {
    const v = e.detail.value;
    this._nickDirty = v !== (app.globalData.userInfo && app.globalData.userInfo.nickName);
    const patch = { 'user.nickName': v };
    if (this.data.nickFocus) patch.nickFocus = false;
    this.setData(patch);
  },
  onNickBlur() {
    if (this._nickDirty) {
      this._nickDirty = false;
      this.updateUser({ nickName: this.data.user.nickName });
    }
  },

  async updateUser(patch) {
    try {
      const r = await callCloud('login', { patch });
      if (r && r.user) {
        app.globalData.userInfo = r.user;
        this.setData({ user: r.user });
      }
    } catch (e) {
      wx.showToast({ title: '保存失败', icon: 'none' });
    }
  },

  onAllowFollow(e) {
    const allow = e.detail.value;
    const prev = this.data.user && this.data.user.allowFollow !== false;
    if (allow === prev) return;
    const verb = allow ? '开启' : '关闭';
    const content = allow
      ? '开启后，其他人可以扫码关注你，并经你同意后查看你的账单。'
      : '关闭后，已同意关注你的人将被取消，对方无法再查看你的账单。';
    wx.showModal({
      title: `确认${verb}被关注？`,
      content,
      confirmText: verb,
      cancelText: '取消',
      success: async m => {
        if (!m.confirm) {
          // 用户取消：还原开关状态
          const back = { ...this.data.user, allowFollow: prev };
          this.setData({ user: back });
          app.globalData.userInfo = back;
          return;
        }
        // 乐观更新
        const user = { ...this.data.user, allowFollow: allow };
        this.setData({ user });
        app.globalData.userInfo = user;
        try {
          const r = await setAllowFollow(allow);
          if (r && r.ok) {
            wx.showToast({ title: allow ? '已开启被关注' : '已关闭被关注', icon: 'none' });
            this.loadFollows();
          } else {
            wx.showToast({ title: (r && r.error) || '失败', icon: 'none' });
            this.setData({ user: { ...this.data.user, allowFollow: prev } });
          }
        } catch (err) {
          wx.showToast({ title: '失败', icon: 'none' });
          this.setData({ user: { ...this.data.user, allowFollow: prev } });
        }
      }
    });
  },

  clearCache() {
    wx.clearStorage({ success: () => wx.showToast({ title: '已清除', icon: 'success' }) });
  },

  onAbout() {
    wx.showModal({
      title: '薄荷账',
      content: '每日记账，轻量好用。\n只记支出，专注省下每一笔。\n\n数据隔离，安全私密。',
      showCancel: false,
      confirmText: '知道了'
    });
  }
});
