const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

// 生成打开小程序的小程序码（wxacode.getUnlimited），上传云存储后返回 fileID
// 线上版未发布时降级体验版；都失败则返回 ok:false，前端海报退化为纯文字落款
exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文' };

  // 支持传入自定义落地页 path（如邀请码深链到关注页）；去掉前导斜杠以符合 getUnlimited 要求
  const scene = (event && event.scene) || 'from=poster';
  let path = (event && event.path) || '';
  if (path && path.startsWith('/')) path = path.slice(1);

  let buffer;
  try {
    const res = await cloud.openapi.wxacode.getUnlimited({
      scene,               // 必填参数（≤32 可见字符），账单页会忽略该 query
      width: 430,
      envVersion: 'release',
      checkPath: false,
      path: path || undefined
    });
    buffer = res && res.buffer;
  } catch (e) {
    console.error('[wxacode] release 版失败：', e.errCode || '', e.errMsg || e.message || e);
    try {
      const res = await cloud.openapi.wxacode.getUnlimited({
        scene,
        width: 430,
        envVersion: 'trial',
        checkPath: false,
        path: path || undefined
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
