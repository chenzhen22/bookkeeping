// pages/chats/chats.js
const { listChats, sendReminder } = require('../../utils/db.js');
const { lastPreview } = require('../../utils/chat-store.js');
const app = getApp();

Page({
  data: { chats: [] },

  onShow() {
    this.loadChats();
    this.maybeRequestSubscribe();
  },

  async loadChats() {
    try {
      const r = await listChats();
      if (!r || !r.ok) return;
      const chats = r.chats.map(c => {
        const local = wx.getStorageSync('chat:' + c.peerOpenid) || [];
        return {
          peerOpenid: c.peerOpenid,
          nickName: c.nickName,
          avatarUrl: c.avatarUrl,
          unread: c.unread,
          preview: lastPreview(local) || '点击开始聊天',
          ts: local.length ? local[local.length - 1].ts : 0,
        };
      });
      chats.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      this.setData({ chats });
    } catch (e) { /* 静默 */ }
  },

  // 首次进入引导授权「接收消息提醒」（积累订阅配额，平台限制）
  maybeRequestSubscribe() {
    if (app.globalData && app.globalData.reminderAsked) return;
    if (!wx.requestSubscribeMessage) return;
    app.globalData = app.globalData || {};
    app.globalData.reminderAsked = true;
    // 模板 ID 需与 sendReminder 云函数一致
    const TPL = 'FnxGv4vxREdYQgnXvr5AXLTC32c_2vsBpAOQAJoEgdc';
    if (TPL === 'REPLACE_WITH_TEMPLATE_ID') return;
    wx.requestSubscribeMessage({
      tmplIds: [TPL],
      success: () => {},
      fail: () => {},
    });
  },

  openChat(e) {
    const { peer, nick } = e.currentTarget.dataset;
    wx.navigateTo({ url: '/pages/chat/chat?peer=' + encodeURIComponent(peer) + '&nick=' + encodeURIComponent(nick || '') });
  },

  onSendReminder() {
    if (!this.data.chats.length) { wx.showToast({ title: '暂无可提醒的好友', icon: 'none' }); return; }
    wx.showActionSheet({
      itemList: this.data.chats.map(c => c.nickName),
      success: ans => this.pickReminderTarget(this.data.chats[ans.tapIndex]),
      fail: () => {},
    });
  },

  pickReminderTarget(c) {
    wx.showModal({
      title: '给 ' + c.nickName + ' 发提醒', editable: true, placeholderText: '自定义提醒内容',
      success: async m => {
        if (!m.confirm) return;
        wx.showLoading({ title: '发送中' });
        try {
          const r = await sendReminder(c.peerOpenid, m.content || '');
          wx.hideLoading();
          if (r && r.ok) wx.showToast({ title: '已提醒', icon: 'success' });
          else wx.showToast({ title: (r && r.error) || '失败', icon: 'none' });
        } catch (e) { wx.hideLoading(); wx.showToast({ title: '失败', icon: 'none' }); }
      },
    });
  },
});
