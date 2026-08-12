const PREFIX = 'bohe:follow:';

function buildFollowPayload(openid) {
  return PREFIX + openid;
}

function parseFollowPayload(raw) {
  if (typeof raw !== 'string' || !raw.startsWith(PREFIX)) return null;
  const openid = raw.slice(PREFIX.length);
  return openid || null;
}

module.exports = { buildFollowPayload, parseFollowPayload };
