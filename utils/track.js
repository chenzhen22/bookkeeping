// 轻量埋点封装：统一走微信自定义分析（wx.reportAnalytics）
// 注意：在 mp 后台「统计 → 自定义分析」创建同名事件后才能在看板查看数据；未配置时调用静默成功
const VALID_TYPES = ['string', 'number', 'boolean'];

function sanitizeProps(props) {
  if (!props || typeof props !== 'object') return {};
  const out = {};
  for (const k of Object.keys(props)) {
    const v = props[k];
    if (v === null || v === undefined) continue;
    if (!VALID_TYPES.includes(typeof v)) continue;
    if (typeof v === 'number' && Number.isNaN(v)) continue;
    out[k] = v;
  }
  return out;
}

// sender 可注入以便测试；默认走 wx.reportAnalytics，任何异常吞掉不影响业务
let _sender = (name, props) => {
  try { wx.reportAnalytics(name, props); } catch (e) { /* 静默 */ }
};

function track(event, props) {
  if (!event || typeof event !== 'string') return;
  try { _sender(event, sanitizeProps(props)); } catch (e) { /* 静默 */ }
}

// 测试专用：替换/恢复 sender（传 null 恢复默认）
function _setSender(fn) {
  _sender = fn || ((name, props) => {
    try { wx.reportAnalytics(name, props); } catch (e) { /* 静默 */ }
  });
}

module.exports = { sanitizeProps, track, _setSender };
