# 消息功能 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 为相互关注的用户新增「消息」tab，支持聊天（文字/表情/语音，本地保存可删）与独立的小程序订阅消息提醒（内容自定义）。

**Architecture:** 方案 B——`messages` 集合做「中转邮局」：发送方写消息入云，接收方打开会话时 `pullMessages` 拉取未投递消息并写入本地、随后删除云端记录；本地为正式聊天记录。提醒是独立动作，走 `cloud.openapi.subscribeMessage.send`。沿用现有自包含云函数 + co-located 纯逻辑模块 + OPENID 鉴权模式。

**Tech Stack:** 微信小程序（云开发）、wx-server-sdk ~2.6.3、Node 原生 `node --test` 单测。

## Global Constraints

- 云函数不能跨文件夹 require；每个云函数文件夹自带 `package.json`（`wx-server-sdk: ~2.6.3`）+ co-located 纯逻辑模块。
- 客户端（`utils/`）与服务端（`cloudfunctions/`）不共享模块；常量两边各自内联。
- 金额/时间用整数/`db.serverDate()`；消息 `sentAt` 用 `db.serverDate()`。
- 风格：2 空格缩进、无分号、中文注释正常、`style: "v2"` 不变。
- 纯逻辑模块必须 `node --test tests/*.test.js` 通过；云函数 glue 仅 `node -c` 语法检查（wx.* 未解析但语法可查）。
- 相互关注 = 两条 `follows` 双向均 `accepted`。
- 订阅消息 template_id 需在管理后台创建「消息提醒」模板（含 `thing` 字段）后填入常量；接收方需 `wx.requestSubscribeMessage` 授权（平台限制）。
- 语音文件存云存储，本地只存 fileID。

参考 spec：`docs/superpowers/specs/2026-08-18-messaging-design.md`。

---

### Task 1: 相互关注判定纯逻辑 `mutual.js`

**Files:**
- Create: `cloudfunctions/listChats/mutual.js`
- Test: `tests/mutual.test.js`

**Interfaces:**
- Consumes: 无（纯函数）。
- Produces: `isMutual(outgoing, incoming, meOpenid)` → 返回相互关注 peer openid 数组。`outgoing` = 我作为 follower 的 accepted follows 文档数组；`incoming` = 我作为 target 的 accepted follows 文档数组。

- [ ] **Step 1: Write the failing test**

```js
// tests/mutual.test.js
const test = require('node:test');
const assert = require('node:assert');
const { isMutual } = require('../cloudfunctions/listChats/mutual.js');

test('双向 accepted 返回 peer', () => {
  const outgoing = [{ followerOpenid: 'me', targetOpenid: 'peer', status: 'accepted' }];
  const incoming = [{ followerOpenid: 'peer', targetOpenid: 'me', status: 'accepted' }];
  assert.deepStrictEqual(isMutual(outgoing, incoming, 'me'), ['peer']);
});

test('仅单向 accepted 不返回', () => {
  const outgoing = [{ followerOpenid: 'me', targetOpenid: 'peer', status: 'accepted' }];
  const incoming = [];
  assert.deepStrictEqual(isMutual(outgoing, incoming, 'me'), []);
});

test('pending 不算', () => {
  const outgoing = [{ followerOpenid: 'me', targetOpenid: 'peer', status: 'accepted' }];
  const incoming = [{ followerOpenid: 'peer', targetOpenid: 'me', status: 'pending' }];
  assert.deepStrictEqual(isMutual(outgoing, incoming, 'me'), []);
});

test('多个相互关注', () => {
  const outgoing = [
    { followerOpenid: 'me', targetOpenid: 'a', status: 'accepted' },
    { followerOpenid: 'me', targetOpenid: 'b', status: 'accepted' },
  ];
  const incoming = [
    { followerOpenid: 'a', targetOpenid: 'me', status: 'accepted' },
    { followerOpenid: 'b', targetOpenid: 'me', status: 'accepted' },
  ];
  assert.deepStrictEqual(isMutual(outgoing, incoming, 'me'), ['a', 'b']);
});

test('空入参安全', () => {
  assert.deepStrictEqual(isMutual([], [], 'me'), []);
  assert.deepStrictEqual(isMutual(null, null, 'me'), []);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/mutual.test.js`
Expected: FAIL with `Cannot find module '../cloudfunctions/listChats/mutual.js'`

- [ ] **Step 3: Write minimal implementation**

```js
// cloudfunctions/listChats/mutual.js
// 相互关注判定：我关注对方且对方关注我，双方均 accepted。
function isMutual(outgoing, incoming, meOpenid) {
  const out = (outgoing || [])
    .filter(d => d.status === 'accepted' && d.followerOpenid === meOpenid)
    .map(d => d.targetOpenid);
  const inSet = new Set((incoming || [])
    .filter(d => d.status === 'accepted' && d.targetOpenid === meOpenid)
    .map(d => d.followerOpenid));
  return out.filter(peer => inSet.has(peer));
}
module.exports = { isMutual };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/mutual.test.js`
Expected: PASS（5 个 test 全过）

- [ ] **Step 5: Commit**

```bash
git add cloudfunctions/listChats/mutual.js tests/mutual.test.js
git commit -m "feat(msg): 相互关注判定纯逻辑 mutual.js"
```

---

### Task 2: 消息校验纯逻辑 `message-validate.js`

**Files:**
- Create: `cloudfunctions/sendMessage/message-validate.js`
- Test: `tests/message-validate.test.js`

**Interfaces:**
- Consumes: 无。
- Produces: `validateMessage(input)` → `{ ok, error? }` 或 `{ ok, data }`。校验 `type`（`text|emoji|voice`）、内容长度、语音字段。`input = { peer, type, content?, voiceFileID?, duration? }`。

- [ ] **Step 1: Write the failing test**

```js
// tests/message-validate.test.js
const test = require('node:test');
const assert = require('node:assert');
const { validateMessage } = require('../cloudfunctions/sendMessage/message-validate.js');

test('text 合法', () => {
  const r = validateMessage({ peer: 'p', type: 'text', content: 'hi' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.content, 'hi');
});

test('emoji 合法', () => {
  const r = validateMessage({ peer: 'p', type: 'emoji', content: '😀' });
  assert.strictEqual(r.ok, true);
});

test('voice 合法', () => {
  const r = validateMessage({ peer: 'p', type: 'voice', voiceFileID: 'cloud://x', duration: 5 });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.voiceFileID, 'cloud://x');
});

test('缺 peer', () => {
  const r = validateMessage({ type: 'text', content: 'hi' });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /peer/);
});

test('非法 type', () => {
  const r = validateMessage({ peer: 'p', type: 'img', content: 'x' });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /type/);
});

test('text 内容超长截断为 ok', () => {
  const long = 'a'.repeat(1001);
  const r = validateMessage({ peer: 'p', type: 'text', content: long });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.content.length, 1000);
});

test('text 空内容不通过', () => {
  const r = validateMessage({ peer: 'p', type: 'text', content: '' });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /内容/);
});

test('voice 缺 fileID 不通过', () => {
  const r = validateMessage({ peer: 'p', type: 'voice', duration: 5 });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /voice/);
});

test('voice duration 超限不通过', () => {
  const r = validateMessage({ peer: 'p', type: 'voice', voiceFileID: 'cloud://x', duration: 61 });
  assert.strictEqual(r.ok, false);
  assert.match(r.error, /时长/);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/message-validate.test.js`
Expected: FAIL with `Cannot find module`

- [ ] **Step 3: Write minimal implementation**

```js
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/message-validate.test.js`
Expected: PASS（9 个 test 全过）

- [ ] **Step 5: Commit**

```bash
git add cloudfunctions/sendMessage/message-validate.js tests/message-validate.test.js
git commit -m "feat(msg): 消息校验纯逻辑 message-validate.js"
```

---

### Task 3: 提醒字段组装纯逻辑 `reminder-logic.js`

**Files:**
- Create: `cloudfunctions/sendReminder/reminder-logic.js`
- Test: `tests/reminder-logic.test.js`

**Interfaces:**
- Consumes: 无。
- Produces: `buildReminderData(content)` → 订阅消息 `data` 对象（`thing` 字段，≤20 字截断）。`truncateContent(raw, max=20)` → 截断字符串。

- [ ] **Step 1: Write the failing test**

```js
// tests/reminder-logic.test.js
const test = require('node:test');
const assert = require('node:assert');
const { buildReminderData, truncateContent } = require('../cloudfunctions/sendReminder/reminder-logic.js');

test('truncateContent 短文本原样', () => {
  assert.strictEqual(truncateContent('你好', 20), '你好');
});

test('truncateContent 超长截断', () => {
  const long = '一二三四五六七八九十一二三四五六七八九十1234567890';
  assert.strictEqual(truncateContent(long, 20).length, 20);
});

test('buildReminderData 返回 thing 字段', () => {
  const d = buildReminderData('记得记账');
  assert.strictEqual(d.thing.value, '记得记账');
});

test('buildReminderData 超长截断到20', () => {
  const long = '一二三四五六七八九十一二三四五六七八九十1234567890';
  const d = buildReminderData(long);
  assert.strictEqual(d.thing.value.length, 20);
});

test('buildReminderData 空内容回退默认文案', () => {
  const d = buildReminderData('');
  assert.strictEqual(d.thing.value, '你收到一条新消息');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/reminder-logic.test.js`
Expected: FAIL with `Cannot find module`

- [ ] **Step 3: Write minimal implementation**

```js
// cloudfunctions/sendReminder/reminder-logic.js
const MAX_THING = 20;
const DEFAULT_TEXT = '你收到一条新消息';

function truncateContent(raw, max) {
  const m = max == null ? MAX_THING : max;
  let s = (raw == null ? '' : raw).toString();
  if (s.length > m) s = s.slice(0, m);
  return s;
}

function buildReminderData(content) {
  const value = (content || '').toString().trim() ? truncateContent(content, MAX_THING) : DEFAULT_TEXT;
  return { thing: { value } };
}
module.exports = { buildReminderData, truncateContent };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/reminder-logic.test.js`
Expected: PASS（5 个 test 全过）

- [ ] **Step 5: Commit**

```bash
git add cloudfunctions/sendReminder/reminder-logic.js tests/reminder-logic.test.js
git commit -m "feat(msg): 提醒字段组装纯逻辑 reminder-logic.js"
```

---

### Task 4: 本地聊天记录纯逻辑 `utils/chat-store.js`

**Files:**
- Create: `utils/chat-store.js`
- Test: `tests/chat-store.test.js`

**Interfaces:**
- Consumes: 无（纯函数，操作内存数组）。
- Produces:
  - `appendMessage(list, msg)` → 新数组，FIFO 保留最近 200 条，`msg` 含 `{ id, dir, type, content, voiceFileID, duration, ts }`。
  - `deleteMessage(list, id)` → 新数组，删除指定 id。
  - `clearConversation()` → `[]`。
  - `lastPreview(list)` → 最后一条消息预览字符串（`voice` → `[语音]`，`emoji`/`text` → content，空 → `''`）。
  - `MAX_PER_CHAT = 200`。

- [ ] **Step 1: Write the failing test**

```js
// tests/chat-store.test.js
const test = require('node:test');
const assert = require('node:assert');
const { appendMessage, deleteMessage, clearConversation, lastPreview, MAX_PER_CHAT } = require('../utils/chat-store.js');

test('appendMessage 追加并保留 id', () => {
  const list = appendMessage([], { id: '1', dir: 'out', type: 'text', content: 'hi', ts: 1 });
  assert.strictEqual(list.length, 1);
  assert.strictEqual(list[0].id, '1');
});

test('appendMessage FIFO 超过上限裁剪', () => {
  let list = [];
  for (let i = 0; i < MAX_PER_CHAT + 5; i++) list = appendMessage(list, { id: String(i), dir: 'out', type: 'text', content: 'x', ts: i });
  assert.strictEqual(list.length, MAX_PER_CHAT);
  assert.strictEqual(list[0].id, '5'); // 前5条被裁掉
});

test('deleteMessage 删除指定 id', () => {
  const list = [
    { id: '1', dir: 'out', type: 'text', content: 'a', ts: 1 },
    { id: '2', dir: 'out', type: 'text', content: 'b', ts: 2 },
  ];
  const after = deleteMessage(list, '1');
  assert.strictEqual(after.length, 1);
  assert.strictEqual(after[0].id, '2');
});

test('clearConversation 返回空数组', () => {
  assert.deepStrictEqual(clearConversation(), []);
});

test('lastPreview text/emoji 取内容', () => {
  assert.strictEqual(lastPreview([{ type: 'text', content: 'hi' }]), 'hi');
  assert.strictEqual(lastPreview([{ type: 'emoji', content: '😀' }]), '😀');
});

test('lastPreview voice 取 [语音]', () => {
  assert.strictEqual(lastPreview([{ type: 'voice' }]), '[语音]');
});

test('lastPreview 空列表返回空串', () => {
  assert.strictEqual(lastPreview([]), '');
});

test('lastPreview 取最后一条', () => {
  const list = [
    { type: 'text', content: 'a' },
    { type: 'text', content: 'b' },
  ];
  assert.strictEqual(lastPreview(list), 'b');
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/chat-store.test.js`
Expected: FAIL with `Cannot find module`

- [ ] **Step 3: Write minimal implementation**

```js
// utils/chat-store.js
const MAX_PER_CHAT = 200;

function appendMessage(list, msg) {
  const next = [...(list || []), msg];
  if (next.length > MAX_PER_CHAT) next.splice(0, next.length - MAX_PER_CHAT);
  return next;
}

function deleteMessage(list, id) {
  return (list || []).filter(m => m.id !== id);
}

function clearConversation() {
  return [];
}

function lastPreview(list) {
  const arr = list || [];
  if (!arr.length) return '';
  const last = arr[arr.length - 1];
  if (!last) return '';
  if (last.type === 'voice') return '[语音]';
  return (last.content || '').toString();
}

module.exports = { appendMessage, deleteMessage, clearConversation, lastPreview, MAX_PER_CHAT };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/chat-store.test.js`
Expected: PASS（8 个 test 全过）

- [ ] **Step 5: Commit**

```bash
git add utils/chat-store.js tests/chat-store.test.js
git commit -m "feat(msg): 本地聊天记录纯逻辑 chat-store.js"
```

---

### Task 5: `listChats` 云函数

**Files:**
- Create: `cloudfunctions/listChats/index.js`
- Create: `cloudfunctions/listChats/package.json`
- Consumes (from Task 1): `require('./mutual.js')` → `{ isMutual }`.

**Interfaces:**
- Produces: 云函数 `listChats`，无入参，返回 `{ ok, chats: [{ peerOpenid, nickName, avatarUrl, unread }] }`。

- [ ] **Step 1: Write `package.json`**

```json
{ "name": "listChats", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 2: Write `index.js`**

```js
// cloudfunctions/listChats/index.js
const cloud = require('wx-server-sdk');
const { isMutual } = require('./mutual.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文' };

  // 我关注且 accepted
  const outgoing = (await db.collection('follows')
    .where({ followerOpenid: OPENID, status: 'accepted' }).get()).data;
  // 关注我且 accepted
  const incoming = (await db.collection('follows')
    .where({ targetOpenid: OPENID, status: 'accepted' }).get()).data;

  const peers = isMutual(outgoing, incoming, OPENID);
  if (!peers.length) return { ok: true, chats: [] };

  // 昵称/头像：先取 incoming 快照（followerNickName/followerAvatar），缺失查 users
  const missIds = [];
  const snapMap = {};
  incoming.forEach(d => {
    if (peers.includes(d.followerOpenid)) {
      snapMap[d.followerOpenid] = { nickName: d.followerNickName, avatarUrl: d.followerAvatar };
      if (!d.followerNickName) missIds.push(d.followerOpenid);
    }
  });
  if (missIds.length) {
    const us = (await db.collection('users').where({ _openid: _.in(missIds) }).get()).data;
    us.forEach(u => { snapMap[u._openid] = { nickName: u.nickName || '微信用户', avatarUrl: u.avatarUrl || '' }; });
  }

  // 未读：messages 中 receiverOpenid=我 && senderOpenid=peer 的未投递数
  const unreadQ = await db.collection('messages')
    .where({ receiverOpenid: OPENID, senderOpenid: _.in(peers) })
    .get();
  const unreadMap = {};
  (unreadQ.data || []).forEach(m => { unreadMap[m.senderOpenid] = (unreadMap[m.senderOpenid] || 0) + 1; });

  const chats = peers.map(p => ({
    peerOpenid: p,
    nickName: (snapMap[p] && snapMap[p].nickName) || '微信用户',
    avatarUrl: (snapMap[p] && snapMap[p].avatarUrl) || '',
    unread: unreadMap[p] || 0,
  }));
  return { ok: true, chats };
};
```

- [ ] **Step 3: Syntax-check**

Run: `node -c cloudfunctions/listChats/index.js`
Expected: 无输出（语法正确）

- [ ] **Step 4: Run all pure-logic tests still green**

Run: `node --test tests/mutual.test.js`
Expected: PASS（5 个）

- [ ] **Step 5: Commit**

```bash
git add cloudfunctions/listChats/
git commit -m "feat(msg): listChats 云函数"
```

---

### Task 6: `sendMessage` 云函数

**Files:**
- Create: `cloudfunctions/sendMessage/index.js`
- Create: `cloudfunctions/sendMessage/package.json`
- Consumes (from Task 2): `require('./message-validate.js')` → `{ validateMessage }`；复用 `mutual.js`（复制到本文件夹，云函数不能跨文件夹 require）。

**Interfaces:**
- Produces: 云函数 `sendMessage`，入参 `{ peer, type, content?, voiceFileID?, duration? }`，返回 `{ ok }` 或 `{ ok:false, error }`。插入 `messages` 文档（`senderOpenid=OPENID`），**不**推订阅消息。

- [ ] **Step 1: Write `package.json`**

```json
{ "name": "sendMessage", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 2: Copy `mutual.js` into this folder**

将 `cloudfunctions/listChats/mutual.js` 原样复制为 `cloudfunctions/sendMessage/mutual.js`（内容完全相同）。云函数独立打包，不能跨文件夹 require。

- [ ] **Step 3: Write `index.js`**

```js
// cloudfunctions/sendMessage/index.js
const cloud = require('wx-server-sdk');
const { validateMessage } = require('./message-validate.js');
const { isMutual } = require('./mutual.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const v = validateMessage(event);
  if (!v.ok) return { ok: false, error: v.error };
  const { peer, type, content, voiceFileID, duration } = v.data;
  if (peer === OPENID) return { ok: false, error: '不能给自己发消息' };

  // 校验相互关注
  const outgoing = (await db.collection('follows')
    .where({ followerOpenid: OPENID, targetOpenid: peer, status: 'accepted' }).get()).data;
  const incoming = (await db.collection('follows')
    .where({ followerOpenid: peer, targetOpenid: OPENID, status: 'accepted' }).get()).data;
  if (!isMutual(outgoing, incoming, OPENID).length) return { ok: false, error: '非相互关注' };

  const data = { senderOpenid: OPENID, receiverOpenid: peer, type, sentAt: db.serverDate() };
  if (type === 'voice') { data.voiceFileID = voiceFileID; data.duration = duration; data.content = ''; }
  else { data.content = content; data.voiceFileID = ''; data.duration = 0; }

  await db.collection('messages').add({ data });
  return { ok: true };
};
```

- [ ] **Step 4: Syntax-check**

Run: `node -c cloudfunctions/sendMessage/index.js`
Expected: 无输出

- [ ] **Step 5: Run pure-logic tests still green**

Run: `node --test tests/message-validate.test.js tests/mutual.test.js`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add cloudfunctions/sendMessage/
git commit -m "feat(msg): sendMessage 云函数"
```

---

### Task 7: `pullMessages` 云函数

**Files:**
- Create: `cloudfunctions/pullMessages/index.js`
- Create: `cloudfunctions/pullMessages/package.json`
- Consumes: 复制 `mutual.js`（同 Task 6 做法）。

**Interfaces:**
- Produces: 云函数 `pullMessages`，入参 `{ peer }`，返回 `{ ok, messages: [{...}] }`。拉取 `receiverOpenid=我 && senderOpenid=peer` 的未投递消息，按 `sentAt` 升序，随后删除云端记录。

- [ ] **Step 1: Write `package.json`**

```json
{ "name": "pullMessages", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 2: Copy `mutual.js` into this folder**

复制 `cloudfunctions/listChats/mutual.js` 为 `cloudfunctions/pullMessages/mutual.js`（内容相同）。

- [ ] **Step 3: Write `index.js`**

```js
// cloudfunctions/pullMessages/index.js
const cloud = require('wx-server-sdk');
const { isMutual } = require('./mutual.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { peer } = event || {};
  if (!peer) return { ok: false, error: '缺少 peer' };
  if (peer === OPENID) return { ok: false, error: '非法 peer' };

  // 校验相互关注
  const outgoing = (await db.collection('follows')
    .where({ followerOpenid: OPENID, targetOpenid: peer, status: 'accepted' }).get()).data;
  const incoming = (await db.collection('follows')
    .where({ followerOpenid: peer, targetOpenid: OPENID, status: 'accepted' }).get()).data;
  if (!isMutual(outgoing, incoming, OPENID).length) return { ok: false, error: '非相互关注' };

  const res = await db.collection('messages')
    .where({ receiverOpenid: OPENID, senderOpenid: peer })
    .orderBy('sentAt', 'asc')
    .limit(200)
    .get();

  const messages = res.data.map(m => ({
    id: m._id, type: m.type, content: m.content || '',
    voiceFileID: m.voiceFileID || '', duration: m.duration || 0,
    ts: m.sentAt ? new Date(m.sentAt).getTime() : Date.now(),
  }));

  // 投递完成：删除云端记录
  await Promise.all(res.data.map(m => db.collection('messages').doc(m._id).remove()));

  return { ok: true, messages };
};
```

- [ ] **Step 4: Syntax-check**

Run: `node -c cloudfunctions/pullMessages/index.js`
Expected: 无输出

- [ ] **Step 5: Run pure-logic tests still green**

Run: `node --test tests/mutual.test.js`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add cloudfunctions/pullMessages/
git commit -m "feat(msg): pullMessages 云函数"
```

---

### Task 8: `sendReminder` 云函数

**Files:**
- Create: `cloudfunctions/sendReminder/index.js`
- Create: `cloudfunctions/sendReminder/package.json`
- Consumes (from Task 3): `require('./reminder-logic.js')` → `{ buildReminderData }`；复制 `mutual.js`。

**Interfaces:**
- Produces: 云函数 `sendReminder`，入参 `{ peer, content }`，调用 `cloud.openapi.subscribeMessage.send`。返回 `{ ok }` 或 `{ ok:false, error }`。

- [ ] **Step 1: Write `package.json`**

```json
{ "name": "sendReminder", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 2: Copy `mutual.js` into this folder**

复制 `cloudfunctions/listChats/mutual.js` 为 `cloudfunctions/sendReminder/mutual.js`（内容相同）。

- [ ] **Step 3: Write `index.js`**

```js
// cloudfunctions/sendReminder/index.js
const cloud = require('wx-server-sdk');
const { buildReminderData } = require('./reminder-logic.js');
const { isMutual } = require('./mutual.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

// 在小程序管理后台创建「消息提醒」订阅消息模板后填入此 templateId
const REMINDER_TEMPLATE_ID = 'REPLACE_WITH_TEMPLATE_ID';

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

  try {
    const res = await cloud.openapi.subscribeMessage.send({
      touser: peer,
      templateId: REMINDER_TEMPLATE_ID,
      page: 'pages/chat/chat?peer=' + encodeURIComponent(peer),
      data: buildReminderData(content || ''),
      miniprogramState: 'formal',
    });
    if (res.errCode && res.errCode !== 0) {
      return { ok: false, error: mapSubErr(res.errCode) };
    }
    return { ok: true };
  } catch (e) {
    const code = e && e.errCode;
    return { ok: false, error: mapSubErr(code) };
  }
};

function mapSubErr(code) {
  if (code === 43101) return '对方未授权或额度不足';
  if (code === 40037) return '模板 ID 无效';
  return '订阅消息发送失败(' + (code == null ? 'unknown' : code) + ')';
}
```

- [ ] **Step 4: Syntax-check**

Run: `node -c cloudfunctions/sendReminder/index.js`
Expected: 无输出

- [ ] **Step 5: Run pure-logic tests still green**

Run: `node --test tests/reminder-logic.test.js`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add cloudfunctions/sendReminder/
git commit -m "feat(msg): sendReminder 云函数"
```

---

### Task 9: 客户端 utils（db 封装 / voice / emoji）

**Files:**
- Create: `utils/voice.js`
- Create: `utils/emoji.js`
- Modify: `utils/db.js`（新增 4 个封装）
- Consumes (from Task 4): `utils/chat-store.js`（页面前续任务提供，已存在）。

**Interfaces:**
- Produces:
  - `utils/db.js` 导出新增：`listChats()`, `sendMessage(payload)`, `pullMessages(peerOpenid)`, `sendReminder(peerOpenid, content)`。
  - `utils/voice.js`：`createRecorder()` → 录制控制器（start/stop/onStop 回调 tempFilePath）；`uploadVoice(filePath)` → Promise<fileID>；`playVoice(fileID)` → InnerAudioContext。
  - `utils/emoji.js`：`EMOJIS` 数组。

- [ ] **Step 1: Write `utils/emoji.js`**

```js
// utils/emoji.js
// 表情面板常用 emoji（unicode 文本，存入 content 与普通文字同等处理）
const EMOJIS = [
  '😀','😁','😂','🤣','😃','😄','😅','😆',
  '😉','😊','😋','😍','😘','😎','🙂','🤔',
  '😐','😴','😭','😤','😡','🥳','🤩','🤗',
  '👍','👎','👏','🙏','💪','🎉','💰','💸',
];
module.exports = { EMOJIS };
```

- [ ] **Step 2: Write `utils/voice.js`**

```js
// utils/voice.js
// 语音录制/上传/播放封装（微信小程序 RecorderManager + 云存储 + InnerAudioContext）

function createRecorder() {
  const rec = wx.getRecorderManager();
  return {
    start() {
      rec.start({ duration: 60000, format: 'aac', sampleRate: 44100, numberOfChannels: 1 });
    },
    stop() { rec.stop(); },
    onStop(fn) { rec.onStop(res => fn(res.tempFilePath, res.duration || 0)); },
    onError(fn) { rec.onError(fn); },
  };
}

function uploadVoice(filePath) {
  return new Promise((resolve, reject) => {
    const ts = Date.now();
    wx.cloud.uploadFile({
      cloudPath: 'messages/voice/' + ts + '.mp3',
      filePath,
      success: res => resolve(res.fileID),
      fail: err => reject(err),
    });
  });
}

function playVoice(fileID) {
  const audio = wx.createInnerAudioContext();
  audio.src = fileID;
  audio.play();
  return audio;
}

module.exports = { createRecorder, uploadVoice, playVoice };
```

- [ ] **Step 3: Modify `utils/db.js` — 新增 4 个封装**

在 `utils/db.js` 文件末尾的 `module.exports` 之前插入：

```js
const listChats = () => callCloud('listChats');
const sendMessage = (payload) => callCloud('sendMessage', payload);
const pullMessages = (peerOpenid) => callCloud('pullMessages', { peer: peerOpenid });
const sendReminder = (peerOpenid, content) => callCloud('sendReminder', { peer: peerOpenid, content });
```

并把 `module.exports` 改为：

```js
module.exports = {
  callCloud, getBillsRange, getStats, saveBill, deleteBill,
  shareQr, requestFollow, listFollows, approveFollow, rejectFollow, setAlias, unfollow, setAllowFollow,
  listChats, sendMessage, pullMessages, sendReminder,
};
```

- [ ] **Step 4: Syntax-check all**

Run: `node -c utils/voice.js && node -c utils/emoji.js && node -c utils/db.js`
Expected: 无输出

- [ ] **Step 5: Run chat-store tests still green**

Run: `node --test tests/chat-store.test.js`
Expected: PASS

- [ ] **Step 6: Commit**

```bash
git add utils/voice.js utils/emoji.js utils/db.js
git commit -m "feat(msg): 客户端 voice/emoji/db 封装"
```

---

### Task 10: 会话列表页 `pages/chats`

**Files:**
- Create: `pages/chats/chats.js`
- Create: `pages/chats/chats.json`
- Create: `pages/chats/chats.wxml`
- Create: `pages/chats/chats.wxss`
- Modify: `app.json`（注册页面路径；tabBar 注册留到 Task 12）
- Consumes: `utils/db.js`（listChats）、`utils/chat-store.js`（lastPreview + 本地存储 key 读取）。

**Interfaces:**
- Produces: 会话列表页。`onShow` 调 `listChats` + 读本地每个 `chat:<peer>` 的最后预览，渲染列表；点列表项跳 `pages/chat/chat?peer=<peer>&nick=<nick>`；「发提醒」入口弹选择 + 输入框。

- [ ] **Step 1: Write `chats.json`**

```json
{ "usingComponents": {}, "navigationBarTitleText": "消息" }
```

- [ ] **Step 2: Write `chats.js`**

```js
// pages/chats/chats.js
const { listChats, sendReminder } = require('../../utils/db.js');
const { lastPreview } = require('../../utils/chat-store.js');
const app = getApp();

Page({
  data: { chats: [] },

  onShow() {
    this.loadChats();
    this.maybeRequestSubscribe();
  },

  async loadChats() {
    try {
      const r = await listChats();
      if (!r || !r.ok) return;
      const chats = r.chats.map(c => {
        const local = wx.getStorageSync('chat:' + c.peerOpenid) || [];
        return {
          peerOpenid: c.peerOpenid,
          nickName: c.nickName,
          avatarUrl: c.avatarUrl,
          unread: c.unread,
          preview: lastPreview(local) || '点击开始聊天',
          ts: local.length ? local[local.length - 1].ts : 0,
        };
      });
      chats.sort((a, b) => (b.ts || 0) - (a.ts || 0));
      this.setData({ chats });
    } catch (e) { /* 静默 */ }
  },

  // 首次进入引导授权「接收消息提醒」（积累订阅配额，平台限制）
  maybeRequestSubscribe() {
    if (app.globalData && app.globalData.reminderAsked) return;
    if (!wx.requestSubscribeMessage) return;
    app.globalData = app.globalData || {};
    app.globalData.reminderAsked = true;
    // 模板 ID 需与 sendReminder 云函数一致
    const TPL = 'REPLACE_WITH_TEMPLATE_ID';
    if (TPL === 'REPLACE_WITH_TEMPLATE_ID') return;
    wx.requestSubscribeMessage({
      tmplIds: [TPL],
      success: () => {},
      fail: () => {},
    });
  },

  openChat(e) {
    const { peer, nick } = e.currentTarget.dataset;
    wx.navigateTo({ url: '/pages/chat/chat?peer=' + encodeURIComponent(peer) + '&nick=' + encodeURIComponent(nick || '') });
  },

  onSendReminder() {
    if (!this.data.chats.length) { wx.showToast({ title: '暂无可提醒的好友', icon: 'none' }); return; }
    wx.showActionSheet({
      itemList: this.data.chats.map(c => c.nickName),
      success: ans => this.pickReminderTarget(this.data.chats[ans.tapIndex]),
      fail: () => {},
    });
  },

  pickReminderTarget(c) {
    wx.showModal({
      title: '给 ' + c.nickName + ' 发提醒', editable: true, placeholderText: '自定义提醒内容',
      success: async m => {
        if (!m.confirm) return;
        wx.showLoading({ title: '发送中' });
        try {
          const r = await sendReminder(c.peerOpenid, m.content || '');
          wx.hideLoading();
          if (r && r.ok) wx.showToast({ title: '已提醒', icon: 'success' });
          else wx.showToast({ title: (r && r.error) || '失败', icon: 'none' });
        } catch (e) { wx.hideLoading(); wx.showToast({ title: '失败', icon: 'none' }); }
      },
    });
  },
});
```

- [ ] **Step 3: Write `chats.wxml`**

```xml
<view class="chats">
  <view class="topbar">
    <text class="title">消息</text>
    <text class="remind" bindtap="onSendReminder">发提醒</text>
  </view>
  <view wx:if="{{!chats.length}}" class="empty">还没有相互关注的好友</view>
  <view wx:for="{{chats}}" wx:key="peerOpenid"
        class="row" bindtap="openChat"
        data-peer="{{item.peerOpenid}}" data-nick="{{item.nickName}}">
    <image class="avatar" src="{{item.avatarUrl}}" mode="aspectFill"></image>
    <view class="mid">
      <view class="row1">
        <text class="nick">{{item.nickName}}</text>
        <text wx:if="{{item.unread}}" class="badge">{{item.unread}}</text>
      </view>
      <text class="preview">{{item.preview}}</text>
    </view>
  </view>
</view>
```

- [ ] **Step 4: Write `chats.wxss`**

```css
.chats { min-height: 100vh; background: #f3f6f9; }
.topbar { display: flex; justify-content: space-between; align-items: center; padding: 24rpx 32rpx; background: #fff; }
.title { font-size: 36rpx; font-weight: 600; }
.remind { color: #3eb575; font-size: 28rpx; }
.empty { text-align: center; color: #9aa5b1; padding: 120rpx 0; font-size: 28rpx; }
.row { display: flex; align-items: center; padding: 24rpx 32rpx; background: #fff; border-bottom: 1rpx solid #f0f2f5; }
.avatar { width: 80rpx; height: 80rpx; border-radius: 50%; background: #eef1f4; flex-shrink: 0; }
.mid { margin-left: 24rpx; flex: 1; overflow: hidden; }
.row1 { display: flex; align-items: center; }
.nick { font-size: 30rpx; color: #1f2d3d; }
.badge { margin-left: 16rpx; background: #f5455c; color: #fff; font-size: 22rpx; border-radius: 20rpx; padding: 2rpx 14rpx; }
.preview { display: block; margin-top: 8rpx; font-size: 26rpx; color: #9aa5b1; overflow: hidden; white-space: nowrap; text-overflow: ellipsis; }
```

- [ ] **Step 5: Register page in `app.json`**

在 `app.json` 的 `pages` 数组追加 `"pages/chats/chats"`（tabBar 注册在 Task 12 一并处理）。修改后 `pages` 为：

```json
"pages": ["pages/bills/bills", "pages/stats/stats", "pages/mine/mine", "pages/chats/chats"],
```

- [ ] **Step 6: Syntax-check**

Run: `node -c pages/chats/chats.js`
Expected: 无输出

- [ ] **Step 7: Commit**

```bash
git add pages/chats/ app.json
git commit -m "feat(msg): 会话列表页 chats"
```

---

### Task 11: 聊天页 `pages/chat`

**Files:**
- Create: `pages/chat/chat.js`
- Create: `pages/chat/chat.json`
- Create: `pages/chat/chat.wxml`
- Create: `pages/chat/chat.wxss`
- Consumes: `utils/db.js`（sendMessage, pullMessages）、`utils/voice.js`、`utils/emoji.js`、`utils/chat-store.js`。

**Interfaces:**
- Produces: 聊天页。`onLoad` 取 `peer`/`nick` 参数；`onShow` 调 `pullMessages` 写入本地 + 渲染；底部输入栏：文字 + 表情面板 + 语音（长按录制→上传→发送）；长按消息删除；清空会话。

- [ ] **Step 1: Write `chat.json`**

```json
{ "usingComponents": {}, "navigationBarTitleText": "聊天" }
```

- [ ] **Step 2: Write `chat.js`**

```js
// pages/chat/chat.js
const { sendMessage, pullMessages } = require('../../utils/db.js');
const { appendMessage, deleteMessage, clearConversation, lastPreview } = require('../../utils/chat-store.js');
const { createRecorder, uploadVoice, playVoice } = require('../../utils/voice.js');
const { EMOJIS } = require('../../utils/emoji.js');

Page({
  data: {
    peer: '', nick: '微信用户',
    messages: [],
    inputText: '', emojiOpen: false, voiceRec: false,
    emojis: EMOJIS,
  },

  onLoad(q) {
    const peer = decodeURIComponent(q.peer || '');
    const nick = decodeURIComponent(q.nick || '');
    this.setData({ peer, nick: nick || '微信用户' });
    wx.setNavigationBarTitle({ title: nick || '聊天' });
    this.rec = createRecorder();
    this.rec.onStop((filePath, duration) => this.onVoiceReady(filePath, duration));
    this.rec.onError(() => wx.showToast({ title: '录音失败', icon: 'none' }));
    this.loadLocal();
  },

  onShow() { this.pull(); },

  loadLocal() {
    const list = wx.getStorageSync('chat:' + this.data.peer) || [];
    this.setData({ messages: list });
  },

  saveLocal(list) {
    wx.setStorageSync('chat:' + this.data.peer, list);
    this.setData({ messages: list });
  },

  async pull() {
    if (!this.data.peer) return;
    try {
      const r = await pullMessages(this.data.peer);
      if (!r || !r.ok) return;
      let list = wx.getStorageSync('chat:' + this.data.peer) || [];
      (r.messages || []).forEach(m => {
        list = appendMessage(list, { id: m.id, dir: 'in', type: m.type, content: m.content, voiceFileID: m.voiceFileID, duration: m.duration, ts: m.ts });
      });
      this.saveLocal(list);
    } catch (e) { /* 静默 */ }
  },

  onInput(e) { this.setData({ inputText: e.detail.value }); },

  toggleEmoji() { this.setData({ emojiOpen: !this.data.emojiOpen }); },
  pickEmoji(e) {
    const text = this.data.inputText + e.currentTarget.dataset.e;
    this.setData({ inputText: text });
  },

  async sendText() {
    const content = (this.data.inputText || '').trim();
    if (!content) return;
    this.setData({ inputText: '' });
    const ts = Date.now();
    const list = appendMessage(wx.getStorageSync('chat:' + this.data.peer) || [], { id: 'o' + ts, dir: 'out', type: 'text', content, ts });
    this.saveLocal(list);
    try {
      const r = await sendMessage({ peer: this.data.peer, type: 'text', content });
      if (!r || !r.ok) wx.showToast({ title: (r && r.error) || '发送失败', icon: 'none' });
    } catch (e) { wx.showToast({ title: '发送失败', icon: 'none' }); }
  },

  // 长按语音按钮录制
  startVoice() { this.setData({ voiceRec: true }); this.rec.start(); },
  async endVoice() {
    if (!this.data.voiceRec) return;
    this.setData({ voiceRec: false });
    this.rec.stop(); // onStop 回调触发 onVoiceReady
  },
  cancelVoice() { this.setData({ voiceRec: false }); this.rec.stop(); },

  async onVoiceReady(filePath, duration) {
    if (!filePath) return;
    wx.showLoading({ title: '上传语音' });
    let fileID;
    try { fileID = await uploadVoice(filePath); }
    catch (e) { wx.hideLoading(); wx.showToast({ title: '语音上传失败', icon: 'none' }); return; }
    wx.hideLoading();
    const ts = Date.now();
    const list = appendMessage(wx.getStorageSync('chat:' + this.data.peer) || [], { id: 'o' + ts, dir: 'out', type: 'voice', voiceFileID: fileID, duration, ts });
    this.saveLocal(list);
    try {
      const r = await sendMessage({ peer: this.data.peer, type: 'voice', voiceFileID: fileID, duration });
      if (!r || !r.ok) wx.showToast({ title: (r && r.error) || '发送失败', icon: 'none' });
    } catch (e) { wx.showToast({ title: '发送失败', icon: 'none' }); }
  },

  playVoice(e) {
    const id = e.currentTarget.dataset.id;
    const m = this.data.messages.find(x => x.id === id);
    if (m && m.voiceFileID) playVoice(m.voiceFileID);
  },

  onLongPress(e) {
    const id = e.currentTarget.dataset.id;
    wx.showActionSheet({
      itemList: ['删除'],
      success: ans => {
        if (ans.tapIndex === 0) {
          const list = deleteMessage(wx.getStorageSync('chat:' + this.data.peer) || [], id);
          this.saveLocal(list);
        }
      },
      fail: () => {},
    });
  },

  clearAll() {
    wx.showModal({
      title: '清空会话', content: '删除与该好友的全部本地聊天记录？',
      success: m => {
        if (!m.confirm) return;
        this.saveLocal(clearConversation());
      },
    });
  },
});
```

- [ ] **Step 3: Write `chat.wxml`**

```xml
<view class="chat">
  <scroll-view class="stream" scroll-y scroll-into-view="bottom" scroll-with-animation>
    <view wx:for="{{messages}}" wx:key="id" class="msg {{item.dir}}" id="{{item.id}}">
      <view class="bubble" data-id="{{item.id}}" bindlongpress="onLongPress">
        <text wx:if="{{item.type !== 'voice'}}" class="text">{{item.content}}</text>
        <view wx:else class="voice" data-id="{{item.id}}" bindtap="playVoice">
          <text>🔊 {{item.duration}}″</text>
        </view>
      </view>
    </view>
    <view id="bottom"></view>
  </scroll-view>

  <view wx:if="{{emojiOpen}}" class="emoji-panel">
    <view wx:for="{{emojis}}" wx:key="*this" class="emoji-cell"
          bindtap="pickEmoji" data-e="{{item}}">{{item}}</view>
  </view>

  <view class="input-bar">
    <text class="icon" bindtap="toggleEmoji">{{emojiOpen ? '键盘' : '😀'}}</text>
    <input class="text-input" value="{{inputText}}" bindinput="onInput"
           bindconfirm="sendText" placeholder="说点什么…" confirm-type="send" />
    <button wx:if="{{inputText}}" class="send" size="mini" bindtap="sendText">发送</button>
    <text wx:else class="voice-btn"
          bindtouchstart="startVoice" bindtouchend="endVoice" bindtouchcancel="cancelVoice">
      {{voiceRec ? '松开发送' : '按住说话'}}
    </text>
  </view>

  <view class="clear-row"><text bindtap="clearAll">清空会话</text></view>
</view>
```

- [ ] **Step 4: Write `chat.wxss`**

```css
.chat { display: flex; flex-direction: column; height: 100vh; background: #f3f6f9; }
.stream { flex: 1; padding: 24rpx; }
.msg { display: flex; margin: 16rpx 0; }
.msg.out { justify-content: flex-end; }
.msg.in { justify-content: flex-start; }
.bubble { max-width: 70%; padding: 16rpx 24rpx; border-radius: 20rpx; font-size: 30rpx; word-break: break-all; }
.msg.out .bubble { background: #3eb575; color: #fff; }
.msg.in .bubble { background: #fff; color: #1f2d3d; }
.voice text { display: block; }
.emoji-panel { display: flex; flex-wrap: wrap; background: #fff; padding: 16rpx; border-top: 1rpx solid #f0f2f5; }
.emoji-cell { width: 12.5%; text-align: center; padding: 20rpx 0; font-size: 44rpx; }
.input-bar { display: flex; align-items: center; padding: 16rpx 24rpx; background: #fff; border-top: 1rpx solid #f0f2f5; }
.icon { font-size: 44rpx; margin-right: 16rpx; }
.text-input { flex: 1; height: 64rpx; background: #f0f2f5; border-radius: 12rpx; padding: 0 20rpx; font-size: 28rpx; }
.send { margin-left: 16rpx; }
.voice-btn { margin-left: 16rpx; color: #3eb575; font-size: 28rpx; padding: 8rpx 20rpx; }
.clear-row { text-align: center; padding: 16rpx; color: #9aa5b1; font-size: 24rpx; }
```

- [ ] **Step 5: Syntax-check**

Run: `node -c pages/chat/chat.js`
Expected: 无输出

- [ ] **Step 6: Commit**

```bash
git add pages/chat/
git commit -m "feat(msg): 聊天页 chat"
```

---

### Task 12: tabBar 注册 + 订阅消息模板常量

**Files:**
- Modify: `app.json`（tabBar 新增「消息」项）
- Modify: `app.js`（globalData 加 `reminderAsked: false`）

**Interfaces:**
- Produces: 「消息」tab 上线；`reminderAsked` 标记位。

- [ ] **Step 1: Modify `app.json` tabBar**

在 `app.json` 的 `tabBar.list` 数组末尾追加（保持其它项不变）：

```json
{ "pagePath": "pages/chats/chats", "text": "消息" }
```

完整 `tabBar.list`：

```json
"list": [
  { "pagePath": "pages/bills/bills", "text": "账单" },
  { "pagePath": "pages/stats/stats", "text": "统计" },
  { "pagePath": "pages/mine/mine", "text": "我的" },
  { "pagePath": "pages/chats/chats", "text": "消息" }
]
```

- [ ] **Step 2: Modify `app.js` globalData**

把 `app.js` 中：

```js
globalData: { userInfo: null, cloudInited: false, viewer: null },
```

改为：

```js
globalData: { userInfo: null, cloudInited: false, viewer: null, reminderAsked: false },
```

- [ ] **Step 3: Syntax-check**

Run: `node -c app.js`
Expected: 无输出

- [ ] **Step 4: Run full test suite**

Run: `node --test tests/*.test.js`
Expected: 所有纯逻辑 test PASS（mutual / message-validate / reminder-logic / chat-store + 既有 test）

- [ ] **Step 5: Commit**

```bash
git add app.json app.js
git commit -m "feat(msg): tabBar 新增消息 tab + globalData reminderAsked"
```

- [ ] **Step 6: 运维提示（人工，不属代码）**

部署与配置清单（交给用户在微信开发者工具/管理后台执行，非代码步骤）：
1. 在小程序管理后台「订阅消息」创建「消息提醒」模板（含 `thing` 字段），拷贝 template_id。
2. 把 template_id 填入两处占位 `REPLACE_WITH_TEMPLATE_ID`：
   - `cloudfunctions/sendReminder/index.js` 的 `REMINDER_TEMPLATE_ID`
   - `pages/chats/chats.js` 的 `TPL`
3. 右键以下云函数文件夹「上传并部署：云端安装依赖」：`listChats`、`sendMessage`、`pullMessages`、`sendReminder`。
4. 云数据库确认 `messages` 集合存在（云函数首次写入会自动建集合）；权限保持默认「仅创建者可读写」。

---

## Self-Review（计划完成后核对）

1. **Spec 覆盖**：
   - 聊天（文字/表情/语音）→ Task 2（校验）+6（发送）+7（拉取）+9（voice/emoji）+11（聊天页）。✅
   - 本地保存可删 → Task 4（chat-store）+11（删除/清空）。✅
   - 相互关注校验 → Task 1（mutual）+5/6/7/8 各云函数调用。✅
   - 独立消息提醒、内容自定义 → Task 3（reminder-logic）+8（sendReminder）+10（发提醒入口）。✅
   - 入口「消息」tab → Task 10（会话列表页）+12（tabBar）。✅
   - 订阅消息授权 + template_id 占位 → Task 10 maybeRequestSubscribe + Task 12 运维清单。✅
2. **占位扫描**：除 `REPLACE_WITH_TEMPLATE_ID`（计划明确为运维填入项，非计划占位）外无 TBD/TODO。✅
3. **类型一致性**：`appendMessage`/`deleteMessage`/`clearConversation`/`lastPreview` 在 Task 4 定义，Task 10/11 使用名称一致；`isMutual`、`validateMessage`、`buildReminderData` 跨任务签名一致；`mutual.js` 在 listChats/sendMessage/pullMessages/sendReminder 各复制一份（云函数独立打包约束）。✅
