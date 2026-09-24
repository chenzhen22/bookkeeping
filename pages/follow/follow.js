const { parseFollowShareQuery } = require('../../utils/qr.js');
const { callCloud, requestFollow } = require('../../utils/db.js');
const { track } = require('../../utils/track.js');
const app = getApp();

Page({
  data: {
    valid: false,        // 分享卡片参数是否有效
    target: '',
    inviterNick: '',
    nick: '',
    nickFocus: false,
    state: 'idle'        // idle | sending | sent
  },

  onLoad(options) {
    const q = parseFollowShareQuery(options);
    if (!q) { this.setData({ valid: false }); return; }
    const me = app.globalData.userInfo || {};
    this.setData({
      valid: true,
      target: q.target,
      inviterNick: q.nick || '微信用户',
      nick: me.nickName || ''
    });
    if (!me.nickName) setTimeout(() => this.setData({ nickFocus: true }), 150);
    track('follow_page_view');
  },

  onNickInput(e) {
    this._nickDirty = e.detail.value !== this.data.nick;
    this.setData({ nick: e.detail.value });
  },
  // 失焦即存昵称（复用 login patch），失败静默不阻断关注
  async saveNick() {
    if (!this._nickDirty) return;
    this._nickDirty = false;
    try {
      const r = await callCloud('login', { patch: { nickName: this.data.nick } });
      if (r && r.user) app.globalData.userInfo = r.user;
    } catch (e) { /* 静默 */ }
  },

  async doFollow() {
    if (this.data.state !== 'idle') return;
    const nick = (this.data.nick || '').trim();
    if (!nick) {
      wx.showToast({ title: '先给自己起个昵称', icon: 'none' });
      this.setData({ nickFocus: true });
      return;
    }
    this.setData({ nick, state: 'sending' });
    await this.saveNick();
    try {
      const r = await requestFollow(this.data.target);
      if (r && r.ok) {
        this.setData({ state: 'sent' });
        track('follow_request_sent');
        wx.showToast({ title: '已发送关注请求', icon: 'none' });
      } else {
        this.setData({ state: 'idle' });
        wx.showToast({ title: (r && r.error) || '请求失败', icon: 'none' });
      }
    } catch (e) {
      this.setData({ state: 'idle' });
      wx.showToast({ title: '请求失败', icon: 'none' });
    }
  }
});
