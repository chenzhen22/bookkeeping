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

let ad = null
function getAd() {
  if (ad) return ad
  ad = wx.createRewardedVideoAd({ adUnitId: AD_UNIT_ID })
  ad.onLoad(() => {})
  ad.onError((err) => { console.warn('[ad] 广告错误', err) })
  // 完播才记今日已看；中途关闭(isEnded=false)不记，下次 onShow 还会再弹
  ad.onClose((res) => {
    if (res && res.isEnded) markWatchedToday()
  })
  return ad
}

// 预加载：创建实例并 load，失败静默（不阻塞用户）
function preloadAd() {
  try {
    const instance = getAd()
    instance.load().catch((e) => console.warn('[ad] 预加载失败', e))
  } catch (e) {
    console.warn('[ad] 预创建失败', e)
  }
}

// 展示广告：今日已看则跳过；否则 show()。任何失败静默，不阻塞 App
function tryShowAd() {
  return new Promise((resolve) => {
    if (hasWatchedAdToday()) { resolve(); return }
    let instance
    try { instance = getAd() }
    catch (e) { console.warn('[ad] 创建广告实例失败', e); resolve(); return }
    instance.show().catch((err) => {
      console.warn('[ad] show 失败，尝试 load 后重试', err)
      instance.load().then(() => instance.show()).catch((e) => {
        console.warn('[ad] 仍无法展示', e)
      })
    })
    resolve()
  })
}

module.exports = { AD_UNIT_ID, getTodayKey, hasWatchedAdToday, markWatchedToday, preloadAd, tryShowAd }
