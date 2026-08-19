// cloudfunctions/sendReminder/index.js
const cloud = require('wx-server-sdk');
const { buildReminderData } = require('./reminder-logic.js');
const { isMutual } = require('./mutual.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 在小程序管理后台创建「消息提醒」订阅消息模板后填入此 templateId
const REMINDER_TEMPLATE_ID = 'FnxGv4vxREdYQgnXvr5AXLTC32c_2vsBpAOQAJoEgdc';

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { peer, content } = event || {};
  if (!peer) return { ok: false, error: '缺少 peer' };
  if (peer === OPENID) return { ok: false, error: '不能给自己发提醒' };
  if (!REMINDER_TEMPLATE_ID || REMINDER_TEMPLATE_ID === 'REPLACE_WITH_TEMPLATE_ID') {
    return { ok: false, error: '未配置订阅消息模板' };
  }

  // 校验相互关注
  const outgoing = (await db.collection('follows')
    .where({ followerOpenid: OPENID, targetOpenid: peer, status: 'accepted' }).get()).data;
  const incoming = (await db.collection('follows')
    .where({ followerOpenid: peer, targetOpenid: OPENID, status: 'accepted' }).get()).data;
  if (!isMutual(outgoing, incoming, OPENID).length) return { ok: false, error: '非相互关注' };

  // 取发送者昵称填入 name2（留言者）
  const me = (await db.collection('users').where({ _openid: OPENID }).get()).data[0] || {};
  const senderNick = me.nickName || '';

  try {
    const payload = {
      touser: peer,
      templateId: REMINDER_TEMPLATE_ID,
      data: buildReminderData(content || '', senderNick),
    };
    const res = await cloud.openapi.subscribeMessage.send(payload);
    const errCode = res && res.errCode;
    // 成功：errCode 为 0 / "0" / undefined（无异常即视为送达）
    if (errCode === 0 || errCode === '0' || errCode === undefined || errCode === null) {
      return { ok: true, raw: res };
    }
    return { ok: false, error: '发送失败(' + errCode + '): ' + (res.errMsg || ''), raw: res };
  } catch (e) {
    return { ok: false, error: '发送异常', raw: { errCode: e && e.errCode, errMsg: e && e.errMsg, message: e && e.message } };
  }
};
