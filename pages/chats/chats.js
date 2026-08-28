// pages/chats/chats.js
const { listChats, sendReminder } = require('../../utils/db.js');
const { lastPreview } = require('../../utils/chat-store.js');
const { formatChatTime } = require('../../utils/chat-time.js');
const { refreshMsgBadge } = require('../../utils/msg-badge.js');
const app = getApp();

Page({
  data: { chats: [] },

  onShow() {
    this.loadChats();
    refreshMsgBadge();
  },

  // 必须由用户点击触发（requestSubscribeMessage 要求手势上下文）
  onEnableReminder() {
    const TPL = 'FnxGv4vxREdYQgnXvr5AXLTC32c_2vsBpAOQAJoEgdc';
    wx.requestSubscribeMessage({
      tmplIds: [TPL],
      success: (res) => {
        const st = res && res[TPL];
        if (st === 'accept') wx.showToast({ title: '已开启接收提醒', icon: 'success' });
        else wx.showToast({ title: '未开启', icon: 'none' });
      },
      fail: (err) => {
        wx.showToast({ title: '开启失败', icon: 'none' });
        console.warn('requestSubscribeMessage fail', err);
      },
    });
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
          timeLabel: local.length ? formatChatTime(local[local.length - 1].ts) : '',
        };
      });
      chats.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      this.setData({ chats });
    } catch (e) { /* 静默 */ }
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
