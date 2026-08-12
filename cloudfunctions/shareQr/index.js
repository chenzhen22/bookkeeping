const cloud = require('wx-server-sdk');
const QRCode = require('qrcode');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文' };
  const payload = 'bohe:follow:' + OPENID;
  let buffer;
  try {
    buffer = await QRCode.toBuffer(payload, { type: 'png', width: 320, margin: 2 });
  } catch (e) {
    return { ok: false, error: '生成失败' };
  }
  const cloudPath = 'qrcodes/' + OPENID + '.png';
  const up = await cloud.uploadFile({ cloudPath, fileContent: buffer });
  return { ok: true, fileID: up.fileID };
};
