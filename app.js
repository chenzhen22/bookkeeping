App({
  globalData: { userInfo: null, cloudInited: false },
  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
      return;
    }
    wx.cloud.init({ env: 'REPLACE_WITH_YOUR_ENV_ID', traceUser: true });
    this.globalData.cloudInited = true;
  }
});
