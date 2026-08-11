const { callCloud } = require('../../utils/db.js');
const app = getApp();

Page({
  data: { user: { nickName: '', avatarUrl: '' }, categories: [] },

  onShow() {
    this.loadUser();
    this.loadCats();
  },

  async loadUser() {
    if (app.globalData.userInfo) {
      this.setData({ user: app.globalData.userInfo });
      return;
    }
    try {
      const r = await callCloud('login');
      if (r && r.user) {
        app.globalData.userInfo = r.user;
        this.setData({ user: r.user });
      }
    } catch (e) { /* 静默：未授权不阻断 */ }
  },

  loadCats() {
    const db = wx.cloud.database();
    db.collection('categories').orderBy('order', 'asc').get().then(res => {
      this.setData({ categories: res.data });
    }).catch(() => {});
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

  onNickname(e) { this.updateUser({ nickName: e.detail.value }); },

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

  clearCache() {
    wx.clearStorage({ success: () => wx.showToast({ title: '已清除', icon: 'success' }) });
  }
});
