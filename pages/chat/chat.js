// pages/chat/chat.js
const { sendMessage, pullMessages } = require('../../utils/db.js');
const { appendMessage, deleteMessage, clearConversation } = require('../../utils/chat-store.js');
const { formatClockTime } = require('../../utils/chat-time.js');
const { EMOJIS } = require('../../utils/emoji.js');
const { refreshMsgBadge } = require('../../utils/msg-badge.js');

// 给每条消息补 HH:mm:ss 时间标签（语音功能已移除，历史语音消息显示为 [语音] 文本）
function decorate(list) {
  return (list || []).map(m => ({
    ...m,
    timeLabel: m.ts ? formatClockTime(m.ts) : '',
    display: m.type === 'voice' ? '[语音]' : (m.content || ''),
  }));
}

Page({
  data: {
    peer: '', nick: '微信用户',
    messages: [],
    inputText: '', emojiOpen: false,
    emojis: EMOJIS,
  },

  onLoad(q) {
    const peer = decodeURIComponent(q.peer || '');
    const nick = decodeURIComponent(q.nick || '');
    this.setData({ peer, nick: nick || '微信用户' });
    wx.setNavigationBarTitle({ title: nick || '聊天' });
    this.loadLocal();
  },

  onShow() { this.pull(); },

  loadLocal() {
    const list = wx.getStorageSync('chat:' + this.data.peer) || [];
    this.setData({ messages: decorate(list) });
  },

  saveLocal(list) {
    wx.setStorageSync('chat:' + this.data.peer, list);
    this.setData({ messages: decorate(list) });
  },

  async pull() {
    if (!this.data.peer) return;
    try {
      const r = await pullMessages(this.data.peer);
      if (!r || !r.ok) return;
      let list = wx.getStorageSync('chat:' + this.data.peer) || [];
      (r.messages || []).forEach(m => {
        list = appendMessage(list, { id: m.id, dir: 'in', type: m.type, content: m.content, ts: m.ts });
      });
      this.saveLocal(list);
      refreshMsgBadge(); // 拉取后云端已投递删除，未读角标同步更新
    } catch (e) { /* 静默 */ }
  },

  onInput(e) { this.setData({ inputText: e.detail.value }); },

  toggleEmoji() { this.setData({ emojiOpen: !this.data.emojiOpen }); },
  pickEmoji(e) {
    const text = this.data.inputText + e.currentTarget.dataset.e;
    this.setData({ inputText: text });
  },

  async sendText() {
    const content = (this.data.inputText || '').trim();
    if (!content) return;
    this.setData({ inputText: '' });
    const ts = Date.now();
    const list = appendMessage(wx.getStorageSync('chat:' + this.data.peer) || [], { id: 'o' + ts, dir: 'out', type: 'text', content, ts });
    this.saveLocal(list);
    try {
      const r = await sendMessage({ peer: this.data.peer, type: 'text', content });
      if (!r || !r.ok) wx.showToast({ title: (r && r.error) || '发送失败', icon: 'none' });
    } catch (e) { wx.showToast({ title: '发送失败', icon: 'none' }); }
  },

  onLongPress(e) {
    const id = e.currentTarget.dataset.id;
    wx.showActionSheet({
      itemList: ['删除'],
      success: ans => {
        if (ans.tapIndex === 0) {
          const list = deleteMessage(wx.getStorageSync('chat:' + this.data.peer) || [], id);
          this.saveLocal(list);
        }
      },
      fail: () => {},
    });
  },

  clearAll() {
    wx.showModal({
      title: '清空会话', content: '删除与该好友的全部本地聊天记录？',
      success: m => {
        if (!m.confirm) return;
        this.saveLocal(clearConversation());
      },
    });
  },
});