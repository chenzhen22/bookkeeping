const { preloadAd, tryShowAd } = require('./utils/ad.js')
const { refreshMsgBadge } = require('./utils/msg-badge.js')

App({
  globalData: { userInfo: null, cloudInited: false, viewer: null, reminderAsked: false },
  onLaunch() {
    // 捕获未处理的 Promise 拒绝，把真实原因打到控制台
    if (wx.onUnhandledRejection) {
      wx.onUnhandledRejection((res) => {
        const reason = res && res.reason;
        const msg = reason && (reason.message || JSON.stringify(reason));
        console.error('未处理Promise拒绝:', msg, reason);
      });
    }
    if (wx.onError) {
      wx.onError((err) => console.error('运行时错误:', err));
    }
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
      return;
    }
    wx.cloud.init({ env: 'cloud1-d0gjazb78df0e2076', traceUser: true });
    this.globalData.cloudInited = true;
    // 登录拿用户（openid + 昵称/头像）
    wx.cloud.callFunction({
      name: 'login',
      success: res => {
        if (res.result && res.result.user) this.globalData.userInfo = res.result.user;
      },
      fail: () => console.warn('login 失败')
    });
    preloadAd(); // 预加载激励视频广告，失败静默
    refreshMsgBadge(); // 启动即刷一次「消息」未读角标
  },
  onShow() {
    tryShowAd().catch(() => {}); // 冷启动 + 后台返回都触发；今日已看则跳过
  }
});
