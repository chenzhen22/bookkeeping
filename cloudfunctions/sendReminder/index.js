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
    const res = await cloud.openapi.subscribeMessage.send({
      touser: peer,
      templateId: REMINDER_TEMPLATE_ID,
      page: 'pages/chat/chat?peer=' + encodeURIComponent(peer),
      data: buildReminderData(content || '', senderNick),
      miniprogramState: 'developer', // 未发正式版时用 developer，发布后改 formal
    });
    if (res.errCode && res.errCode !== 0) {
      return { ok: false, error: '发送失败(' + res.errCode + '): ' + (res.errMsg || '') };
    }
    return { ok: true };
  } catch (e) {
    const code = e && e.errCode;
    return { ok: false, error: '发送异常(' + code + '): ' + ((e && e.errMsg) || (e && e.message) || JSON.stringify(e)) };
  }
};

function mapSubErr(code) {
  if (code === 43101) return '对方未授权或额度不足';
  if (code === 40037) return '模板 ID 无效';
  return '订阅消息发送失败(' + (code == null ? 'unknown' : code) + ')';
}
