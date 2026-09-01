// pages/chat/chat.js
const { sendMessage, pullMessages } = require('../../utils/db.js');
const { appendMessage, deleteMessage, clearConversation } = require('../../utils/chat-store.js');
const { buildChatDisplay, paginateMessages } = require('../../utils/chat-time.js');
const { EMOJIS } = require('../../utils/emoji.js');
const { refreshMsgBadge } = require('../../utils/msg-badge.js');

const PAGE = 15; // 每页条数

Page({
  data: {
    peer: '', nick: '微信用户',
    messages: [],            // 当前可见的切片（最近 visibleCount 条）
    inputText: '', emojiOpen: false,
    emojis: EMOJIS,
    visibleCount: PAGE,      // 已展示条数
    hasMore: false,          // 上方是否还有更早的消息
    toView: 'bottom',        // scroll-into-view 目标
  },

  onLoad(q) {
    const peer = decodeURIComponent(q.peer || '');
    const nick = decodeURIComponent(q.nick || '');
    this.setData({ peer, nick: nick || '微信用户' });
    wx.setNavigationBarTitle({ title: nick || '聊天' });
    this.loadLocal();
  },

  onShow() { this.pull(); },

  // 由全量装饰列表刷新可见切片
  applyVisible(scrollBottom) {
    const all = this.allMessages || [];
    const { messages, hasMore } = paginateMessages(all, this.data.visibleCount);
    const patch = { messages, hasMore };
    if (scrollBottom) {
      patch.toView = '';
    }
    this.setData(patch, () => {
      if (scrollBottom) this.setData({ toView: 'bottom' });
    });
  },

  loadLocal() {
    const list = wx.getStorageSync('chat:' + this.data.peer) || [];
    this.allMessages = buildChatDisplay(list);
    this.setData({ visibleCount: PAGE });
    this.applyVisible(true); // 自动滚到最底部
  },

  saveLocal(list) {
    wx.setStorageSync('chat:' + this.data.peer, list);
    this.allMessages = buildChatDisplay(list);
    this.applyVisible(true); // 新消息到达/发出，滚到底
  },

  // 点击「加载更多」：往上再拉一页，并锚定在原顶部消息不动
  loadMore() {
    if (!this.data.hasMore) return;
    const anchorId = (this.data.messages[0] && this.data.messages[0].id) || '';
    const count = Math.min(this.data.visibleCount + PAGE, (this.allMessages || []).length);
    this.setData({ visibleCount: count, toView: '' }, () => {
      this.applyVisible(false);
      if (anchorId) this.setData({ toView: anchorId });
    });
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