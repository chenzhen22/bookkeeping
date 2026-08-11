App({
  globalData: { userInfo: null, cloudInited: false },
  onLaunch() {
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
  }
});
