const PREFIX = 'bohe:follow:';
const FOLLOW_PAGE = '/pages/follow/follow';

function buildFollowPayload(openid) {
  return PREFIX + openid;
}

function parseFollowPayload(raw) {
  if (typeof raw !== 'string' || !raw.startsWith(PREFIX)) return null;
  const openid = raw.slice(PREFIX.length);
  return openid || null;
}

// 关注分享卡片路径：openid 必须是非空且不含斜杠的安全段
function validTarget(openid) {
  return typeof openid === 'string' && openid.length > 0 && !openid.includes('/');
}

function buildFollowPath(openid, nick) {
  if (!validTarget(openid)) return null;
  const n = (nick || '').toString();
  return n
    ? `${FOLLOW_PAGE}?target=${openid}&nick=${encodeURIComponent(n)}`
    : `${FOLLOW_PAGE}?target=${openid}`;
}

// 解析关注页 onLoad 的 query；非法返回 null
function parseFollowShareQuery(options) {
  if (!options || typeof options !== 'object') return null;
  const target = options.target;
  if (!validTarget(target)) return null;
  let nick = '';
  try { nick = options.nick ? decodeURIComponent(options.nick) : ''; } catch (e) { nick = ''; }
  return { target, nick: typeof nick === 'string' ? nick : '' };
}

module.exports = { buildFollowPayload, parseFollowPayload, buildFollowPath, parseFollowShareQuery };
