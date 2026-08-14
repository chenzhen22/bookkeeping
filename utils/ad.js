// 激励视频广告：打开小程序弹出，每天看完一次(isEnded)后当天不再弹
const AD_UNIT_ID = 'adunit-placeholder' // 后台创建广告位后替换
const STORAGE_KEY = 'adWatchedDate'

function getTodayKey(now = new Date()) {
  const y = now.getFullYear()
  const m = String(now.getMonth() + 1).padStart(2, '0')
  const d = String(now.getDate()).padStart(2, '0')
  return `${y}-${m}-${d}`
}

function hasWatchedAdToday(now = new Date()) {
  const v = wx.getStorageSync(STORAGE_KEY)
  return v === getTodayKey(now)
}

function markWatchedToday(now = new Date()) {
  wx.setStorageSync(STORAGE_KEY, getTodayKey(now))
}

module.exports = { AD_UNIT_ID, getTodayKey, hasWatchedAdToday, markWatchedToday }
