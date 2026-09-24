const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

// 生成打开小程序的小程序码（wxacode.getUnlimited），上传云存储后返回 fileID
// 线上版未发布时降级体验版；都失败则返回 ok:false，前端海报退化为纯文字落款
exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文' };

  let buffer;
  try {
    const res = await cloud.openapi.wxacode.getUnlimited({
      scene: 'from=poster',   // 必填参数（≤32 可见字符），账单页会忽略该 query
      width: 430,
      envVersion: 'release',
      checkPath: false
    });
    buffer = res && res.buffer;
  } catch (e) {
    console.error('[wxacode] release 版失败：', e.errCode || '', e.errMsg || e.message || e);
    try {
      const res = await cloud.openapi.wxacode.getUnlimited({
        scene: 'from=poster',
        width: 430,
        envVersion: 'trial',
        checkPath: false
      });
      buffer = res && res.buffer;
    } catch (e2) {
      console.error('[wxacode] trial 版也失败：', e2.errCode || '', e2.errMsg || e2.message || e2);
      return { ok: false, error: '获取小程序码失败:' + (e2.errMsg || e2.message || '未知原因') };
    }
  }
  if (!buffer) return { ok: false, error: '获取小程序码失败' };

  const cloudPath = 'qrcodes/wxacode-' + OPENID + '.png';
  try {
    const up = await cloud.uploadFile({ cloudPath, fileContent: buffer });
    return { ok: true, fileID: up.fileID };
  } catch (e) {
    console.error('[wxacode] uploadFile 失败', e);
    return { ok: false, error: '上传失败' };
  }
};
