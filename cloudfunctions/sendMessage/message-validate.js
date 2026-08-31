// cloudfunctions/sendMessage/message-validate.js
const MAX_LEN = 1000;
const TYPES = ['text', 'emoji']; // 语音功能已移除，不再接受 voice

function validateMessage(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: '参数为空' };
  const { peer, type, content } = input;
  if (!peer || typeof peer !== 'string') return { ok: false, error: '缺少 peer' };
  if (!TYPES.includes(type)) return { ok: false, error: 'type 非法' };

  let c = (content || '').toString();
  if (!c.trim()) return { ok: false, error: '内容为空' };
  if (c.length > MAX_LEN) c = c.slice(0, MAX_LEN);
  return { ok: true, data: { peer, type, content: c } };
}
module.exports = { validateMessage };
