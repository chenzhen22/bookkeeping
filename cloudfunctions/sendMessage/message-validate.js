// cloudfunctions/sendMessage/message-validate.js
const MAX_LEN = 1000;
const MAX_DURATION = 60;
const TYPES = ['text', 'emoji', 'voice'];

function validateMessage(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: '参数为空' };
  const { peer, type, content, voiceFileID, duration } = input;
  if (!peer || typeof peer !== 'string') return { ok: false, error: '缺少 peer' };
  if (!TYPES.includes(type)) return { ok: false, error: 'type 非法' };

  if (type === 'voice') {
    if (!voiceFileID || typeof voiceFileID !== 'string') return { ok: false, error: 'voice 缺少 fileID' };
    const d = Number(duration);
    if (!Number.isFinite(d) || d <= 0 || d > MAX_DURATION) return { ok: false, error: '语音时长超限' };
    return { ok: true, data: { peer, type, voiceFileID, duration: d, content: '' } };
  }

  let c = (content || '').toString();
  if (!c.trim()) return { ok: false, error: '内容为空' };
  if (c.length > MAX_LEN) c = c.slice(0, MAX_LEN);
  return { ok: true, data: { peer, type, content: c } };
}
module.exports = { validateMessage };
