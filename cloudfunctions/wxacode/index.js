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
      width: 430,
      envVersion: 'release',
      checkPath: false
    });
    buffer = res && res.buffer;
  } catch (e) {
    try {
      const res = await cloud.openapi.wxacode.getUnlimited({
        width: 430,
        envVersion: 'trial',
        checkPath: false
      });
      buffer = res && res.buffer;
    } catch (e2) {
      console.error('[wxacode] getUnlimited 失败', e2);
      return { ok: false, error: '获取小程序码失败' };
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
