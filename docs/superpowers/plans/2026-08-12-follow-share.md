# 关注与分享 实现计划

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让用户 A 扫 B 的二维码发起关注请求，B 同意后 A 可在账单/统计页只读查看 B 的支出数据，并能在"我"与多个被关注者之间切换。

**Architecture:** 新增云数据库 `follows` 集合（status: pending/accepted/rejected）承载请求与关系；新增 7 个云函数（shareQr/requestFollow/listFollows/approveFollow/rejectFollow/setAlias/unfollow）；改造 `getBills`/`getStats` 接受可选 `targetOpenid` 并校验 accepted 关注；前端 `app.globalData.viewer` 持有"当前查看对象"，bills/stats 据此切标题/只读态/查询目标。

**Tech Stack:** 微信小程序原生（WXML/WXSS/JS）、微信云开发（wx-server-sdk）、`qrcode` npm（云函数生成 PNG）、`node:test`（纯函数单测）。

## Global Constraints

- 小程序 AppID `wxa062022c19e9e72d`，云环境 `cloud1-d0gjazb78df0e2076`（见 `app.js`）。
- 金额一律整数分；`getBills`/`getStats` 返回结构 `{ ok, ... }` 不变，仅增加 `targetOpenid` 入参分支。
- 云函数模式：每个函数独立文件夹，`index.js` + `package.json`（`wx-server-sdk: ~2.6.3`），纯逻辑抽到同目录 `*.js` 并被 `tests/` 用相对路径 require（参考 `cloudfunctions/saveBill/validateBill.js` + `tests/validateBill.test.js`）。
- 纯逻辑测试：`node --test tests/`，云函数主流程靠体验版手测。
- 前端组件/页面风格沿用现有：`#3eb575` 主色、`.card`/`.sec`/`.set-row` 等既有 class。
- 二维码载荷字符串前缀固定 `bohe:follow:`，后接 openid。

## File Structure

新增：
- `utils/qr.js` — 载荷 build/parse（前端）
- `cloudfunctions/shareQr/{index.js,package.json}`
- `cloudfunctions/requestFollow/{index.js,request-logic.js,package.json}`
- `cloudfunctions/approveFollow/{index.js,package.json}`
- `cloudfunctions/rejectFollow/{index.js,package.json}`
- `cloudfunctions/setAlias/{index.js,package.json}`
- `cloudfunctions/unfollow/{index.js,package.json}`
- `cloudfunctions/listFollows/{index.js,package.json}`
- `tests/qr.test.js`、`tests/request-logic.test.js`
- `pages/mine/share-modal.{wxml,wxss,js,json}` — 分享二维码弹层组件
- `pages/mine/follows-modal.{wxml,wxss,js,json}` — 关注请求/关注列表弹层组件

修改：
- `cloudfunctions/getBills/index.js`、`cloudfunctions/getStats/index.js` — 加 `targetOpenid` 校验
- `utils/db.js` — 透传 targetOpenid + 新增 follow 封装
- `app.js` — globalData 加 `viewer`
- `components/bill-item/bill-item.{js,wxml}` — 加 `readOnly`
- `pages/bills/bills.{js,wxml,wxss}` — viewer 接线 + 切回我按钮
- `pages/stats/stats.{js,wxml,wxss}` — viewer 接线 + 切回我按钮
- `pages/mine/mine.{js,wxml,wxss,json}` — 分享/扫码/请求/列表入口
- `README.md` — 补关注功能说明

---

### Task 1: 前端二维码载荷工具 `utils/qr.js`

**Files:**
- Create: `utils/qr.js`
- Test: `tests/qr.test.js`

**Interfaces:**
- Produces: `buildFollowPayload(openid: string): string`、`parseFollowPayload(raw: string): string|null`。Task 8（db 封装）、Task 12（mine 扫码）依赖。

- [ ] **Step 1: Write failing test**

```js
// tests/qr.test.js
const test = require('node:test');
const assert = require('node:assert');
const { buildFollowPayload, parseFollowPayload } = require('../utils/qr.js');

test('buildFollowPayload 拼接前缀', () => {
  assert.strictEqual(buildFollowPayload('oABC'), 'bohe:follow:oABC');
});

test('parseFollowPayload 合法返回 openid', () => {
  assert.strictEqual(parseFollowPayload('bohe:follow:oABC'), 'oABC');
});

test('parseFollowPayload 非法前缀返回 null', () => {
  assert.strictEqual(parseFollowPayload('https://x.com/y'), null);
  assert.strictEqual(parseFollowPayload(''), null);
  assert.strictEqual(parseFollowPayload(null), null);
  assert.strictEqual(parseFollowPayload('bohe:follow:'), null);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/qr.test.js`
Expected: FAIL — `Cannot find module '../utils/qr.js'`

- [ ] **Step 3: Write minimal implementation**

```js
// utils/qr.js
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
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/qr.test.js`
Expected: PASS (3 tests)

- [ ] **Step 5: Commit**

```bash
git add utils/qr.js tests/qr.test.js
git commit -m "feat: 二维码载荷 build/parse 工具与单测"
```

---

### Task 2: 云函数 `shareQr`（生成二维码图片）

**Files:**
- Create: `cloudfunctions/shareQr/index.js`、`cloudfunctions/shareQr/package.json`

**Interfaces:**
- Produces: `shareQr()` → `{ ok, fileID }` 或 `{ ok:false, error }`。Task 8 封装、Task 12 弹层依赖。
- 载荷字符串与 `utils/qr.js` 的 `buildFollowPayload` 同形（`bohe:follow:<openid>`）——云函数无法跨目录共享前端模块，故此处内联同一前缀。

- [ ] **Step 1: Write implementation**

```js
// cloudfunctions/shareQr/index.js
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
```

```json
// cloudfunctions/shareQr/package.json
{ "name": "shareQr", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3", "qrcode": "~1.5.4" } }
```

- [ ] **Step 2: Deploy & manual test**

在开发者工具右键 `cloudfunctions/shareQr` → 上传并部署：云端安装依赖。然后云开发控制台云函数测试，以模拟登录上下文调用（提供 OPENID）→ 返回 `{ ok:true, fileID }`，并在云存储 `qrcodes/<openid>.png` 看到二维码图片。

- [ ] **Step 3: Commit**

```bash
git add cloudfunctions/shareQr/index.js cloudfunctions/shareQr/package.json
git commit -m "feat: shareQr 云函数生成关注二维码"
```

---

### Task 3: 云函数 `requestFollow`（发起关注请求）

**Files:**
- Create: `cloudfunctions/requestFollow/index.js`、`cloudfunctions/requestFollow/request-logic.js`、`cloudfunctions/requestFollow/package.json`
- Test: `tests/request-logic.test.js`

**Interfaces:**
- `request-logic.js` 导出 `decideRequest(existing: Array, meOpenid: string, targetOpenid: string): { insert: boolean, reason?: string }`。`existing` 为 `(follower=me, target=target)` 的既有 follows 文档数组。
- `requestFollow` 入参 `{ targetOpenid }`，幂等创建 pending。

- [ ] **Step 1: Write failing test**

```js
// tests/request-logic.test.js
const test = require('node:test');
const assert = require('node:assert');
const { decideRequest } = require('../cloudfunctions/requestFollow/request-logic.js');

test('参数缺失不插入', () => {
  assert.strictEqual(decideRequest([], '', 'oB').insert, false);
  assert.strictEqual(decideRequest([], 'oA', '').insert, false);
});

test('不能关注自己', () => {
  assert.strictEqual(decideRequest([], 'oA', 'oA').insert, false);
});

test('无既有记录则插入', () => {
  assert.strictEqual(decideRequest([], 'oA', 'oB').insert, true);
});

test('已有 pending 不重复插入', () => {
  const r = decideRequest([{ status: 'pending' }], 'oA', 'oB');
  assert.strictEqual(r.insert, false);
  assert.match(r.reason, /已请求/);
});

test('已 accepted 不重复插入', () => {
  const r = decideRequest([{ status: 'accepted' }], 'oA', 'oB');
  assert.strictEqual(r.insert, false);
  assert.match(r.reason, /已关注/);
});

test('rejected 记录可重新插入', () => {
  assert.strictEqual(decideRequest([{ status: 'rejected' }], 'oA', 'oB').insert, true);
});
```

- [ ] **Step 2: Run test to verify it fails**

Run: `node --test tests/request-logic.test.js`
Expected: FAIL — module not found

- [ ] **Step 3: Write minimal implementation**

```js
// cloudfunctions/requestFollow/request-logic.js
function decideRequest(existing, meOpenid, targetOpenid) {
  if (!meOpenid || !targetOpenid) return { insert: false, reason: '参数缺失' };
  if (meOpenid === targetOpenid) return { insert: false, reason: '不能关注自己' };
  const active = (existing || []).find(d => d.status === 'pending' || d.status === 'accepted');
  if (active) return { insert: false, reason: active.status === 'accepted' ? '已关注' : '已请求' };
  return { insert: true };
}
module.exports = { decideRequest };
```

- [ ] **Step 4: Run test to verify it passes**

Run: `node --test tests/request-logic.test.js`
Expected: PASS (6 tests)

- [ ] **Step 5: Write cloud function**

```js
// cloudfunctions/requestFollow/index.js
const cloud = require('wx-server-sdk');
const { decideRequest } = require('./request-logic.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { targetOpenid } = event || {};
  // 查既有（follower=me, target=target），不看 status：rejected 也查出来供判断
  const q = await db.collection('follows')
    .where({ followerOpenid: OPENID, targetOpenid }).get();
  const decision = decideRequest(q.data, OPENID, targetOpenid);
  if (!decision.insert) return { ok: false, error: decision.reason };
  await db.collection('follows').add({
    data: {
      followerOpenid: OPENID,
      targetOpenid,
      alias: '',
      targetNickName: '',
      targetAvatar: '',
      status: 'pending',
      createdAt: db.serverDate(),
    },
  });
  return { ok: true };
};
```

```json
// cloudfunctions/requestFollow/package.json
{ "name": "requestFollow", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 6: Deploy & manual test**

上传部署 `requestFollow`。云函数测试：传入 `{ targetOpenid: '<别人的openid>' }` → `{ ok:true }`；再调一次 → `{ ok:false, error:'已请求' }`。

- [ ] **Step 7: Commit**

```bash
git add cloudfunctions/requestFollow tests/request-logic.test.js
git commit -m "feat: requestFollow 关注请求云函数 + 幂等逻辑单测"
```

---

### Task 4: 云函数 `approveFollow` / `rejectFollow`

**Files:**
- Create: `cloudfunctions/approveFollow/{index.js,package.json}`、`cloudfunctions/rejectFollow/{index.js,package.json}`

**Interfaces:**
- 入参 `{ _id }`，均校验 `doc.targetOpenid === caller.OPENID` 且 `status==='pending'`。
- approve 时快照本人 `nickName/avatarUrl` 到 `targetNickName/targetAvatar`。

- [ ] **Step 1: Write approveFollow**

```js
// cloudfunctions/approveFollow/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { _id } = event || {};
  if (!_id) return { ok: false, error: '缺少 _id' };
  let doc;
  try { doc = (await db.collection('follows').doc(_id).get()).data; }
  catch (e) { return { ok: false, error: '记录不存在' }; }
  if (!doc) return { ok: false, error: '记录不存在' };
  if (doc.targetOpenid !== OPENID) return { ok: false, error: '无权操作' };
  if (doc.status !== 'pending') return { ok: false, error: '非待处理' };
  const u = (await db.collection('users').where({ _openid: OPENID }).get()).data[0] || {};
  await db.collection('follows').doc(_id).update({
    data: { status: 'accepted', targetNickName: u.nickName || '', targetAvatar: u.avatarUrl || '' },
  });
  return { ok: true };
};
```

```json
// cloudfunctions/approveFollow/package.json
{ "name": "approveFollow", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 2: Write rejectFollow**

```js
// cloudfunctions/rejectFollow/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { _id } = event || {};
  if (!_id) return { ok: false, error: '缺少 _id' };
  let doc;
  try { doc = (await db.collection('follows').doc(_id).get()).data; }
  catch (e) { { ok: false, error: '记录不存在' }; }  // 见下注释
  if (!doc) return { ok: false, error: '记录不存在' };
  if (doc.targetOpenid !== OPENID) return { ok: false, error: '无权操作' };
  if (doc.status !== 'pending') return { ok: false, error: '非待处理' };
  await db.collection('follows').doc(_id).update({ data: { status: 'rejected' } });
  return { ok: true };
};
```

> 注：上面 catch 块单写一行 `{ ok:false, error:'记录不存在' };` 是笔误——应改为 `return { ok:false, error:'记录不存在' };`。实现时写正确版本：

```js
// cloudfunctions/rejectFollow/index.js（正确版）
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { _id } = event || {};
  if (!_id) return { ok: false, error: '缺少 _id' };
  let doc;
  try { doc = (await db.collection('follows').doc(_id).get()).data; }
  catch (e) { return { ok: false, error: '记录不存在' }; }
  if (!doc) return { ok: false, error: '记录不存在' };
  if (doc.targetOpenid !== OPENID) return { ok: false, error: '无权操作' };
  if (doc.status !== 'pending') return { ok: false, error: '非待处理' };
  await db.collection('follows').doc(_id).update({ data: { status: 'rejected' } });
  return { ok: true };
};
```

```json
// cloudfunctions/rejectFollow/package.json
{ "name": "rejectFollow", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 3: Deploy & manual test**

部署两个函数。结合 Task 3 造一条 pending 记录，分别调 `approveFollow`/`rejectFollow` 验证：越权（targetOpenid≠调用者）返回 `无权操作`；正确 _id 返回 `{ ok:true }` 并改 status。

- [ ] **Step 4: Commit**

```bash
git add cloudfunctions/approveFollow cloudfunctions/rejectFollow
git commit -m "feat: approveFollow/rejectFollow 关注审批云函数"
```

---

### Task 5: 云函数 `setAlias` / `unfollow`

**Files:**
- Create: `cloudfunctions/setAlias/{index.js,package.json}`、`cloudfunctions/unfollow/{index.js,package.json}`

**Interfaces:**
- setAlias `{ _id, alias }`：校验 `followerOpenid===me` 且 `status==='accepted'`。
- unfollow `{ _id }`：校验 `followerOpenid===me`，删除记录。

- [ ] **Step 1: Write setAlias**

```js
// cloudfunctions/setAlias/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { _id, alias } = event || {};
  if (!_id) return { ok: false, error: '缺少 _id' };
  let doc;
  try { doc = (await db.collection('follows').doc(_id).get()).data; }
  catch (e) { return { ok: false, error: '记录不存在' }; }
  if (!doc) return { ok: false, error: '记录不存在' };
  if (doc.followerOpenid !== OPENID) return { ok: false, error: '无权操作' };
  if (doc.status !== 'accepted') return { ok: false, error: '未通过关注' };
  await db.collection('follows').doc(_id).update({ data: { alias: (alias || '').toString().slice(0, 30) } });
  return { ok: true };
};
```

```json
// cloudfunctions/setAlias/package.json
{ "name": "setAlias", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 2: Write unfollow**

```js
// cloudfunctions/unfollow/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { _id } = event || {};
  if (!_id) return { ok: false, error: '缺少 _id' };
  let doc;
  try { doc = (await db.collection('follows').doc(_id).get()).data; }
  catch (e) { return { ok: false, error: '记录不存在' }; }
  if (!doc) return { ok: false, error: '记录不存在' };
  if (doc.followerOpenid !== OPENID) return { ok: false, error: '无权操作' };
  await db.collection('follows').doc(_id).remove();
  return { ok: true };
};
```

```json
// cloudfunctions/unfollow/package.json
{ "name": "unfollow", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 3: Deploy & manual test**

部署。造 accepted 记录后测 setAlias 改 alias、unfollow 删除；测越权返回 `无权操作`。

- [ ] **Step 4: Commit**

```bash
git add cloudfunctions/setAlias cloudfunctions/unfollow
git commit -m "feat: setAlias/unfollow 关注管理云函数"
```

---

### Task 6: 云函数 `listFollows`

**Files:**
- Create: `cloudfunctions/listFollows/{index.js,package.json}`

**Interfaces:**
- 无入参。返回 `{ ok, incoming: [...], following: [...] }`。
  - `incoming`：`targetOpenid=me` 且 `status==='pending'` 的记录，附 `fromUser:{ nickName, avatarUrl }`（从 `users` 按 openid 批量查）。
  - `following`：`followerOpenid=me` 且 `status==='accepted'`，按 `createdAt desc`。

- [ ] **Step 1: Write implementation**

```js
// cloudfunctions/listFollows/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async () => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文' };

  const incoming = (await db.collection('follows')
    .where({ targetOpenid: OPENID, status: 'pending' })
    .orderBy('createdAt', 'desc').get()).data;

  const following = (await db.collection('follows')
    .where({ followerOpenid: OPENID, status: 'accepted' })
    .orderBy('createdAt', 'desc').get()).data;

  // 补请求者昵称/头像
  const ids = [...new Set(incoming.map(d => d.followerOpenid))];
  const userMap = {};
  if (ids.length) {
    const us = (await db.collection('users').where({ _openid: _.in(ids) }).get()).data;
    us.forEach(u => { userMap[u._openid] = u; });
  }
  return {
    ok: true,
    incoming: incoming.map(d => ({
      _id: d._id, followerOpenid: d.followerOpenid, createdAt: d.createdAt,
      fromUser: { nickName: (userMap[d.followerOpenid] || {}).nickName || '薄荷账用户',
                  avatarUrl: (userMap[d.followerOpenid] || {}).avatarUrl || '' },
    })),
    following,
  };
};
```

```json
// cloudfunctions/listFollows/package.json
{ "name": "listFollows", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 2: Deploy & manual test**

部署。造几条 pending 入站 + accepted 出站记录后调用，核对 `incoming`/`following` 与 `fromUser` 拼接正确。

- [ ] **Step 3: Commit**

```bash
git add cloudfunctions/listFollows
git commit -m "feat: listFollows 汇总关注请求与关注列表"
```

---

### Task 7: 改造 `getBills` / `getStats` 支持查看被关注者

**Files:**
- Modify: `cloudfunctions/getBills/index.js`、`cloudfunctions/getStats/index.js`

**Interfaces:**
- 入参加可选 `targetOpenid`。为空 → 查本人（现状不变）；非空且≠本人 → 需 `follows` 存在 `(follower=me, target=targetOpenid, accepted)`，否则 `{ ok:false, error:'未关注或未通过' }`。查询改用该 `viewOpenid`。

- [ ] **Step 1: Modify getBills**

```js
// cloudfunctions/getBills/index.js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { start, end, targetOpenid } = event;
  if (!start || !end) return { ok: false, error: '缺少时间范围' };

  let viewOpenid = OPENID;
  if (targetOpenid && targetOpenid !== OPENID) {
    const f = await db.collection('follows')
      .where({ followerOpenid: OPENID, targetOpenid, status: 'accepted' }).get();
    if (!f.data.length) return { ok: false, error: '未关注或未通过' };
    viewOpenid = targetOpenid;
  }

  const res = await db.collection('bills')
    .where({ _openid: viewOpenid, date: _.gte(new Date(start)).and(_.lte(new Date(end))) })
    .orderBy('date', 'desc')
    .limit(500)
    .get();
  return { ok: true, bills: res.data };
};
```

- [ ] **Step 2: Modify getStats**

在 `exports.main` 开头（取 `OPENID` 与解构 `range/date` 之后、`rangeFor` 之前）插入与 getBills 相同的 target 校验段，并把后续查询 `_openid: OPENID` 改为 `_openid: viewOpenid`：

```js
// cloudfunctions/getStats/index.js —— 仅展示改动点
exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { range = 'month', date, targetOpenid } = event;
  if (!date) return { ok: false, error: '缺少 date' };

  let viewOpenid = OPENID;
  if (targetOpenid && targetOpenid !== OPENID) {
    const f = await db.collection('follows')
      .where({ followerOpenid: OPENID, targetOpenid, status: 'accepted' }).get();
    if (!f.data.length) return { ok: false, error: '未关注或未通过' };
    viewOpenid = targetOpenid;
  }

  const { start, end } = rangeFor(range, new Date(date));

  const res = await db.collection('bills')
    .where({ _openid: viewOpenid, date: _.gte(start).and(_.lte(end)) })
    .orderBy('date', 'asc')
    .limit(500)
    .get();
  // ……后续 total/byCategory/trend 逻辑不变
```

> 注：`rangeFor` 函数与 `trend` 计算逻辑保持原样不动，仅 `_openid` 由 `OPENID` 改为 `viewOpenid`。

- [ ] **Step 3: Deploy & manual test**

部署两个函数。本人不带 targetOpenid → 正常；带别人 targetOpenid 但未 accepted → `未关注或未通过`；已 accepted → 返回对方账单/统计。

- [ ] **Step 4: Commit**

```bash
git add cloudfunctions/getBills/index.js cloudfunctions/getStats/index.js
git commit -m "feat: getBills/getStats 支持按被关注者只读查询"
```

---

### Task 8: `utils/db.js` 封装 follow 相关调用 + targetOpenid 透传

**Files:**
- Modify: `utils/db.js`

**Interfaces:**
- `getBillsRange(start, end, targetOpenid?)`、`getStats(range, date, targetOpenid?)` 增可选第三参。
- 新增 `shareQr()`、`requestFollow(targetOpenid)`、`listFollows()`、`approveFollow(_id)`、`rejectFollow(_id)`、`setAlias(_id, alias)`、`unfollow(_id)`。Task 9–12 依赖。

- [ ] **Step 1: Rewrite utils/db.js**

```js
// utils/db.js
function callCloud(name, data = {}) {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name, data,
      success: (res) => resolve(res.result),
      fail: (err) => {
        console.error('云函数失败', name, err);
        reject(err);
      }
    });
  });
}

const getBillsRange = (start, end, targetOpenid) =>
  callCloud('getBills', { start: start.toISOString(), end: end.toISOString(), targetOpenid: targetOpenid || '' });

const getStats = (range, date, targetOpenid) =>
  callCloud('getStats', { range, date: new Date(date).toISOString(), targetOpenid: targetOpenid || '' });

const saveBill = (payload) => callCloud('saveBill', payload);
const deleteBill = (_id) => callCloud('deleteBill', { _id });

const shareQr = () => callCloud('shareQr');
const requestFollow = (targetOpenid) => callCloud('requestFollow', { targetOpenid });
const listFollows = () => callCloud('listFollows');
const approveFollow = (_id) => callCloud('approveFollow', { _id });
const rejectFollow = (_id) => callCloud('rejectFollow', { _id });
const setAlias = (_id, alias) => callCloud('setAlias', { _id, alias });
const unfollow = (_id) => callCloud('unfollow', { _id });

module.exports = {
  callCloud, getBillsRange, getStats, saveBill, deleteBill,
  shareQr, requestFollow, listFollows, approveFollow, rejectFollow, setAlias, unfollow,
};
```

- [ ] **Step 2: Sanity check**

`node -e "require('./utils/db.js')"` 会因 `wx` 未定义抛错（前端模块）——这是正常的，不入单测。在开发者工具编译无报错即可。

- [ ] **Step 3: Commit**

```bash
git add utils/db.js
git commit -m "feat: db 封装 follow 云函数与 targetOpenid 透传"
```

---

### Task 9: `app.js` 加 `viewer` 全局态

**Files:**
- Modify: `app.js`

**Interfaces:**
- `app.globalData.viewer: null | { openid, nickName }`。bills/stats onShow 读它。Task 10–12 依赖。

- [ ] **Step 1: Edit globalData**

将 `app.js` 第 2 行 `globalData` 改为：

```js
globalData: { userInfo: null, cloudInited: false, viewer: null },
```

（其余 App() 不变。）

- [ ] **Step 2: Commit**

```bash
git add app.js
git commit -m "feat: globalData 加 viewer 当前查看对象"
```

---

### Task 10: `bill-item` 加 `readOnly` 属性

**Files:**
- Modify: `components/bill-item/bill-item.js`、`components/bill-item/bill-item.wxml`

**Interfaces:**
- 新增 property `readOnly: { type: Boolean, value: false }`。为 true 时：不渲染 `.del-btn`、`onTouchStart/Move/End` 直接 return、`onLong` 不触发事件。

- [ ] **Step 1: Edit bill-item.js**

在 `properties` 中加 `readOnly`，并在三个 touch 方法与 `onLong` 顶部加守卫：

```js
// components/bill-item/bill-item.js —— 改动点
  properties: {
    bill: { type: Object, value: {} },
    catMeta: { type: Object, value: {} },
    readOnly: { type: Boolean, value: false }   // 新增
  },
  ...
    onTouchStart(e) {
      if (this.data.readOnly) return;            // 新增
      const t = e.touches[0];
      ...
    },
    onTouchMove(e) {
      if (this.data.readOnly) return;            // 新增
      ...
    },
    onTouchEnd() {
      if (this.data.readOnly) return;            // 新增
      ...
    },
    onLong() {
      if (this.data.readOnly) return;            // 新增
      if (this.data.opened) return;
      this.triggerEvent('longpress', { bill: this.data.bill });
    },
```

- [ ] **Step 2: Edit bill-item.wxml**

```xml
<!-- components/bill-item/bill-item.wxml -->
<view class="swipe">
  <view class="del-btn" catchtap="onDelete" wx:if="{{!readOnly}}">删除</view>
  <view class="row swipe-row {{moving ? '' : 'trans'}}"
        style="transform: translateX({{translateX}}px);"
        bindtap="onTap" bindlongpress="onLong"
        bindtouchstart="onTouchStart" bindtouchmove="onTouchMove" bindtouchend="onTouchEnd">
    <view class="icon">{{catMeta[bill.category].icon || '📝'}}</view>
    <view class="mid">
      <view class="title">{{bill.note || catMeta[bill.category].name}}</view>
      <view class="sub">{{catMeta[bill.category].name}}</view>
    </view>
    <view class="amt">{{displayAmount}}</view>
  </view>
</view>
```

- [ ] **Step 3: Commit**

```bash
git add components/bill-item
git commit -m "feat: bill-item 支持 readOnly 只读态"
```

---

### Task 11: bills 页接线（标题/只读/查询/切回我）

**Files:**
- Modify: `pages/bills/bills.js`、`pages/bills/bills.wxml`、`pages/bills/bills.wxss`

**Interfaces:**
- onShow 读 `app.globalData.viewer` → 设本地 `viewer`、`wx.setNavigationBarTitle`、刷新；refresh 传 `viewer?.openid`；`viewer` 非空时隐藏 fab、bill-item 传 `readOnly`。顶部加「切回我」按钮（仅 viewer 非空显示）。

- [ ] **Step 1: Edit bills.js**

顶部 `const app = getApp();`，`data` 加 `viewer: null`，改 onShow/onLoad/refresh：

```js
// pages/bills/bills.js —— 顶部
const { getBillsRange, saveBill, deleteBill } = require('../../utils/db.js');
const { getMonthRange, shiftMonth } = require('../../utils/date.js');
const { formatYuan, formatMonthLabel } = require('../../utils/format.js');
const { BUILTIN_CATEGORIES } = require('../../constants/categories.js');
const app = getApp();

const catMeta = {};
BUILTIN_CATEGORIES.forEach(c => { catMeta[c.key] = { name: c.name, icon: c.icon }; });

Page({
  data: {
    cursor: Date.now(),
    monthLabel: '',
    monthTotal: 0, monthTotalLabel: '0.00', monthCount: 0,
    groups: [],
    cardVisible: false, editBill: null,
    categories: BUILTIN_CATEGORIES, catMeta,
    viewer: null,            // 新增：null=看自己
  },
  onLoad() { this.applyViewer(); this.refresh().catch(() => {}); },
  onShow() {
    this.applyViewer();
    this.refresh().catch(() => {});
  },
  applyViewer() {
    const v = app.globalData.viewer || null;
    this.setData({ viewer: v });
    wx.setNavigationBarTitle({ title: v ? ('薄荷账（' + v.nickName + '）') : '薄荷账（我）' });
  },
  backToMe() {
    app.globalData.viewer = null;
    this.applyViewer();
    this.refresh().catch(() => {});
  },
  async refresh() {
    const v = this.data.viewer;
    const { start, end } = getMonthRange(new Date(this.data.cursor));
    let res;
    try { res = await getBillsRange(start, end, v && v.openid); }
    catch (e) { console.error('[refresh] getBills 拒绝', e); wx.showToast({ title: '加载失败', icon: 'none' }); return; }
    if (!res || !res.ok) { wx.showToast({ title: (res && res.error) || '加载失败', icon: 'none' }); this.setData({ groups: [], monthTotal: 0, monthTotalLabel: '0.00', monthCount: 0 }); return; }
    const bills = res.bills || [];
    const map = {}, order = [];
    bills.forEach(b => {
      const d = new Date(b.date);
      const key = `${d.getMonth() + 1}月${d.getDate()}日`;
      if (!map[key]) { map[key] = { dateLabel: key, dayTotal: 0, dayTotalLabel: '0.00', items: [] }; order.push(key); }
      map[key].dayTotal += b.amount;
      map[key].dayTotalLabel = formatYuan(map[key].dayTotal);
      map[key].items.push(b);
    });
    const groups = order.map(k => map[k]);
    const monthTotal = bills.reduce((s, b) => s + b.amount, 0);
    this.setData({
      monthLabel: formatMonthLabel(new Date(this.data.cursor)),
      monthTotal, monthTotalLabel: formatYuan(monthTotal), monthCount: bills.length,
      groups, cardVisible: false,
    });
  },
  // prevMonth/nextMonth/openCard/closeCard/onSave/onItemLong/onItemDelete/confirmDelete 保持原样
  // 唯一例外：openCard 在 viewer 非空时不应被触发（wxml 已隐藏 fab），无需改 JS
});
```

- [ ] **Step 2: Edit bills.wxml**

加切回我按钮、隐藏 fab、bill-item 传 readOnly、空态文案随 viewer 变：

```xml
<!-- pages/bills/bills.wxml -->
<view class="page-bg">
  <view class="switch-me" wx:if="{{viewer}}" bindtap="backToMe">‹ 切回我</view>

  <view class="hero">
    <view class="hero-sub">{{monthLabel}} · 支出{{viewer ? ' · ' + viewer.nickName : ''}}</view>
    <view class="hero-amt">¥ {{monthTotalLabel}}</view>
    <view class="hero-foot">共 {{monthCount}} 笔</view>
  </view>

  <view class="month-bar">
    <view class="m-btn" bindtap="prevMonth">‹ {{monthLabel}}</view>
    <view class="m-mid">本月</view>
    <view class="m-btn muted" bindtap="nextMonth">下月 ›</view>
  </view>

  <view class="list">
    <block wx:for="{{groups}}" wx:key="dateLabel">
      <view class="grp-head"><text>{{item.dateLabel}}</text><text>¥ {{item.dayTotalLabel}}</text></view>
      <view class="card grp">
        <bill-item wx:for="{{item.items}}" wx:for-item="b" wx:key="_id"
          bill="{{b}}" catMeta="{{catMeta}}" readOnly="{{!!viewer}}"
          bind:longpress="onItemLong" bind:delete="onItemDelete"></bill-item>
      </view>
    </block>
    <view class="empty muted" wx:if="{{groups.length===0}}">{{viewer ? '对方本月暂无记录' : '本月暂无记录，点右下角 + 记一笔'}}</view>
  </view>

  <view class="fab" bindtap="openCard" wx:if="{{!viewer}}">＋</view>
  <bill-card visible="{{cardVisible}}" categories="{{categories}}"
    editBill="{{editBill}}" bind:save="onSave" bind:close="closeCard"></bill-card>
</view>
```

- [ ] **Step 3: Edit bills.wxss** — 加按钮样式

```css
/* pages/bills/bills.wxss 末尾追加 */
.switch-me { position: fixed; top: 8px; left: 12px; z-index: 60; background: rgba(0,0,0,.35); color: #fff; font-size: 12px; padding: 6px 10px; border-radius: 14px; }
```

- [ ] **Step 4: Manual test**

部署 getBills（Task 7 已部署）。开发版：先在 mine 切到某被关注者 → bills 标题变 `薄荷账（昵称）`、无 fab、左滑失效；点「切回我」恢复。

- [ ] **Step 5: Commit**

```bash
git add pages/bills
git commit -m "feat: bills 页按 viewer 切只读态与查询目标"
```

---

### Task 12: stats 页接线（标题/查询/切回我）

**Files:**
- Modify: `pages/stats/stats.js`、`pages/stats/stats.wxml`、`pages/stats/stats.wxss`

- [ ] **Step 1: Edit stats.js**

加 `const app = getApp();`、`data.viewer`、`applyViewer`/`backToMe`，refresh 传 target：

```js
// pages/stats/stats.js —— 改动点
const app = getApp();
Page({
  data: {
    range: 'month', cursor: Date.now(), dateLabel: '',
    totalCents: 0, totalLabel: '0.00', count: 0,
    ringData: [], legend: [], trendMode: 'bar', barData: [], detailList: [],
    viewer: null,            // 新增
  },
  onLoad() { this.applyViewer(); this.refresh().catch(() => {}); },
  onShow() { this.applyViewer(); this.refresh().catch(() => {}); },   // 新增 onShow
  applyViewer() {
    const v = app.globalData.viewer || null;
    this.setData({ viewer: v });
    wx.setNavigationBarTitle({ title: v ? ('薄荷账（' + v.nickName + '）') : '薄荷账（我）' });
  },
  backToMe() {
    app.globalData.viewer = null;
    this.applyViewer();
    this.refresh().catch(() => {});
  },
  switchRange(e) { this.setData({ range: e.currentTarget.dataset.r }, () => this.refresh().catch(() => {})); },
  prev() { this.shift(-1); }, next() { this.shift(1); },
  shift(d) {
    const c = new Date(this.data.cursor);
    if (this.data.range === 'day') c.setDate(c.getDate() + d);
    else if (this.data.range === 'month') c.setMonth(c.getMonth() + d);
    else c.setFullYear(c.getFullYear() + d);
    this.setData({ cursor: c.getTime() }, () => this.refresh().catch(() => {}));
  },
  async refresh() {
    this.setData({ dateLabel: this.labelFor() });
    const v = this.data.viewer;
    let res;
    try { res = await getStats(this.data.range, new Date(this.data.cursor), v && v.openid); }
    catch (e) { wx.showToast({ title: '加载失败', icon: 'none' }); return; }
    if (!res || !res.ok) { wx.showToast({ title: (res && res.error) || '加载失败', icon: 'none' }); return; }
    // ……后续 ringData/legend/trend 逻辑与原实现一致，不改
  },
  // labelFor() 保持原样
});
```

> 注：refresh 中 `res.total/byCategory/trend` 处理逻辑原样保留（见当前 `stats.js:40-65`），仅 `getStats` 调用多传第三参。

- [ ] **Step 2: Edit stats.wxml** — 顶部加切回我按钮

```xml
<!-- pages/stats/stats.wxml 顶部 page-bg 内首行 -->
<view class="switch-me" wx:if="{{viewer}}" bindtap="backToMe">‹ 切回我</view>
```

- [ ] **Step 3: Edit stats.wxss** — 追加同款按钮样式

```css
/* pages/stats/stats.wxss 末尾追加 */
.switch-me { position: fixed; top: 8px; left: 12px; z-index: 60; background: rgba(0,0,0,.35); color: #fff; font-size: 12px; padding: 6px 10px; border-radius: 14px; }
```

- [ ] **Step 4: Manual test**

切到被关注者 → stats 显示对方统计、标题变；切回我恢复。

- [ ] **Step 5: Commit**

```bash
git add pages/stats
git commit -m "feat: stats 页按 viewer 切查询目标与标题"
```

---

### Task 13: mine 页新增 分享/扫码/请求/关注列表 UI

**Files:**
- Create: `pages/mine/share-modal.{js,wxml,wxss,json}`、`pages/mine/follows-modal.{js,wxml,wxss,json}`
- Modify: `pages/mine/mine.{js,wxml,wxss,json}`

**Interfaces:**
- mine `data` 增 `incoming:[]`、`following:[]`、`shareVisible:false`、`followsVisible:false`、`qrFileID:''`。
- `onShow` 调 `listFollows` 刷新 incoming/following。
- 「分享」→ `shareQr` 拿 fileID → 显示 share-modal。
- 「扫一扫」→ `wx.scanCode` → `parseFollowPayload` → `requestFollow` → toast。
- 关注请求条「同意/拒绝」→ approveFollow/rejectFollow → 刷新。
- 关注列表条：点击 → 设 `app.globalData.viewer = { openid, nickName: alias||targetNickName }` → `wx.switchTab('/pages/bills/bills')`；长按 → `wx.showModal({editable:true})` 改 alias → setAlias；右侧「取消」→ unfollow。
- 顶部「我」条目 → `app.globalData.viewer=null` → switchTab bills。

- [ ] **Step 1: Create share-modal component**

```js
// pages/mine/share-modal/share-modal.js
Component({
  properties: { visible: { type: Boolean, value: false }, fileID: { type: String, value: '' } },
  methods: {
    onClose() { this.triggerEvent('close'); },
    onSave() {
      if (!this.data.fileID) return;
      wx.cloud.downloadFile({
        fileID: this.data.fileID,
        success: r => wx.saveImageToPhotosAlbum({
          filePath: r.tempFilePath,
          success: () => wx.showToast({ title: '已保存', icon: 'success' }),
          fail: () => wx.showToast({ title: '保存失败', icon: 'none' }),
        }),
        fail: () => wx.showToast({ title: '下载失败', icon: 'none' }),
      });
    },
  },
});
```

```xml
<!-- pages/mine/share-modal/share-modal.wxml -->
<view class="mask" wx:if="{{visible}}" bindtap="onClose">
  <view class="box" catchtap="">
    <view class="title">我的二维码</view>
    <image class="qr" src="{{fileID}}" mode="aspectFit" wx:if="{{fileID}}"></image>
    <view class="muted" wx:else>生成中…</view>
    <view class="actions">
      <view class="btn" bindtap="onSave">保存到相册</view>
      <view class="btn ghost" bindtap="onClose">关闭</view>
    </view>
  </view>
</view>
```

```css
/* pages/mine/share-modal/share-modal.wxss */
.mask { position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 100; display: flex; align-items: center; justify-content: center; }
.box { background: #fff; border-radius: 12px; padding: 20px; width: 260px; display: flex; flex-direction: column; align-items: center; }
.title { font-size: 15px; font-weight: 600; margin-bottom: 12px; }
.qr { width: 220px; height: 220px; }
.actions { display: flex; gap: 10px; margin-top: 14px; }
.btn { flex: 1; text-align: center; padding: 8px 0; border-radius: 8px; background: #3eb575; color: #fff; font-size: 14px; }
.btn.ghost { background: #eef2f5; color: #5a6b73; }
.muted { color: #9aa5b1; font-size: 13px; }
```

```json
<!-- pages/mine/share-modal/share-modal.json -->
{ "component": true }
```

- [ ] **Step 2: Create follows-modal component**

```js
// pages/mine/follows-modal/follows-modal.js
Component({
  properties: {
    visible: { type: Boolean, value: false },
    incoming: { type: Array, value: [] },
    following: { type: Array, value: [] },
  },
  methods: {
    onClose() { this.triggerEvent('close'); },
    onApprove(e) { this.triggerEvent('approve', { _id: e.currentTarget.dataset.id }); },
    onReject(e) { this.triggerEvent('reject', { _id: e.currentTarget.dataset.id }); },
    onPick(e) { this.triggerEvent('pick', { _id: e.currentTarget.dataset.id }); },
    onAlias(e) { this.triggerEvent('alias', { _id: e.currentTarget.dataset.id }); },
    onUnfollow(e) { this.triggerEvent('unfollow', { _id: e.currentTarget.dataset.id }); },
    onMe() { this.triggerEvent('me'); },
  },
});
```

```xml
<!-- pages/mine/follows-modal/follows-modal.wxml -->
<view class="mask" wx:if="{{visible}}" bindtap="onClose">
  <view class="sheet" catchtap="">
    <view class="hd">关注<text class="close" bindtap="onClose">关闭</text></view>

    <view class="me-row" bindtap="onMe">
      <text class="me-ico">👤</text><text class="me-nm">薄荷账（我）</text>
    </view>

    <view class="sec-title" wx:if="{{incoming.length}}">关注请求</view>
    <view class="req-row" wx:for="{{incoming}}" wx:key="_id">
      <image class="av" src="{{item.fromUser.avatarUrl}}" wx:if="{{item.fromUser.avatarUrl}}"></image>
      <text class="av-ph" wx:else>🌿</text>
      <text class="nm">{{item.fromUser.nickName}}</text>
      <text class="btn ok" data-id="{{item._id}}" catchtap="onApprove">同意</text>
      <text class="btn ghost" data-id="{{item._id}}" catchtap="onReject">拒绝</text>
    </view>

    <view class="sec-title">我的关注</view>
    <view class="fol-row" wx:for="{{following}}" wx:key="_id" data-id="{{item._id}}" bindtap="onPick" bindlongpress="onAlias">
      <image class="av" src="{{item.targetAvatar}}" wx:if="{{item.targetAvatar}}"></image>
      <text class="av-ph" wx:else>🌿</text>
      <text class="nm">{{item.alias || item.targetNickName || '薄荷账用户'}}</text>
      <text class="btn ghost sm" data-id="{{item._id}}" catchtap="onUnfollow">取消</text>
    </view>
    <view class="muted empty" wx:if="{{!following.length}}">还没有关注的账单</view>
  </view>
</view>
```

```css
/* pages/mine/follows-modal/follows-modal.wxss */
.mask { position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 100; display: flex; align-items: flex-end; }
.sheet { background: #fff; width: 100%; border-radius: 14px 14px 0 0; padding: 14px 16px 24px; max-height: 80vh; overflow-y: auto; }
.hd { font-size: 15px; font-weight: 600; margin-bottom: 8px; display: flex; justify-content: space-between; }
.close { font-size: 13px; color: #9aa5b1; font-weight: 400; }
.me-row { display: flex; align-items: center; padding: 12px 0; border-bottom: 1px solid #f5f7f9; }
.me-ico { margin-right: 10px; } .me-nm { font-size: 14px; font-weight: 600; }
.sec-title { font-size: 13px; color: #9aa5b1; margin: 14px 0 6px; }
.req-row, .fol-row { display: flex; align-items: center; padding: 10px 0; border-bottom: 1px solid #f5f7f9; }
.av { width: 32px; height: 32px; border-radius: 50%; margin-right: 10px; background: #eef2f5; }
.av-ph { width: 32px; line-height: 32px; text-align: center; margin-right: 10px; font-size: 18px; }
.nm { flex: 1; font-size: 14px; }
.btn { font-size: 13px; padding: 4px 10px; border-radius: 6px; margin-left: 8px; }
.btn.ok { background: #3eb575; color: #fff; }
.btn.ghost { background: #eef2f5; color: #5a6b73; }
.btn.sm { font-size: 12px; }
.empty { text-align: center; padding: 16px 0; } .muted { color: #9aa5b1; font-size: 13px; }
```

```json
<!-- pages/mine/follows-modal/follows-modal.json -->
{ "component": true }
```

- [ ] **Step 3: Wire mine.js**

```js
// pages/mine/mine.js
const { callCloud, shareQr, requestFollow, listFollows, approveFollow, rejectFollow, setAlias, unfollow } = require('../../utils/db.js');
const { parseFollowPayload } = require('../../utils/qr.js');
const app = getApp();

Page({
  data: {
    user: { nickName: '', avatarUrl: '' }, categories: [],
    incoming: [], following: [],
    shareVisible: false, qrFileID: '', followsVisible: false,
  },

  onShow() {
    this.loadUser();
    this.loadCats();
    this.loadFollows();
  },

  loadUser() { /* 原实现不动 */ },
  loadCats() { /* 原实现不动 */ },

  async loadFollows() {
    try {
      const r = await listFollows();
      if (r && r.ok) this.setData({ incoming: r.incoming, following: r.following });
    } catch (e) { /* 静默 */ }
  },

  async openShare() {
    this.setData({ shareVisible: true, qrFileID: '' });
    try {
      const r = await shareQr();
      if (r && r.ok) this.setData({ qrFileID: r.fileID });
      else { wx.showToast({ title: (r && r.error) || '生成失败', icon: 'none' }); this.setData({ shareVisible: false }); }
    } catch (e) { wx.showToast({ title: '生成失败', icon: 'none' }); this.setData({ shareVisible: false }); }
  },
  closeShare() { this.setData({ shareVisible: false }); },

  openScan() {
    wx.scanCode({
      onlyFromCamera: true,
      success: async (res) => {
        const targetOpenid = parseFollowPayload(res.result);
        if (!targetOpenid) { wx.showToast({ title: '不是薄荷账二维码', icon: 'none' }); return; }
        try {
          const r = await requestFollow(targetOpenid);
          if (r && r.ok) wx.showToast({ title: '已请求，待对方同意', icon: 'none' });
          else wx.showToast({ title: (r && r.error) || '请求失败', icon: 'none' });
          this.loadFollows();
        } catch (e) { wx.showToast({ title: '请求失败', icon: 'none' }); }
      },
      fail: () => {},
    });
  },

  openFollows() { this.setData({ followsVisible: true }); this.loadFollows(); },
  closeFollows() { this.setData({ followsVisible: false }); },

  async onApprove(e) {
    const r = await approveFollow(e.detail._id);
    if (r && r.ok) wx.showToast({ title: '已同意', icon: 'success' });
    else wx.showToast({ title: (r && r.error) || '失败', icon: 'none' });
    this.loadFollows();
  },
  async onReject(e) {
    const r = await rejectFollow(e.detail._id);
    if (r && r.ok) wx.showToast({ title: '已拒绝', icon: 'none' });
    else wx.showToast({ title: (r && r.error) || '失败', icon: 'none' });
    this.loadFollows();
  },
  async onAlias(e) {
    const _id = e.detail._id;
    wx.showModal({
      title: '修改备注昵称', editable: true, placeholderText: '给 Ta 起个名字',
      success: async m => {
        if (!m.confirm) return;
        const r = await setAlias(_id, m.content);
        if (r && r.ok) wx.showToast({ title: '已更新', icon: 'success' });
        else wx.showToast({ title: (r && r.error) || '失败', icon: 'none' });
        this.loadFollows();
      },
    });
  },
  async onUnfollow(e) {
    const _id = e.detail._id;
    wx.showModal({
      title: '取消关注', content: '不再查看该账单？',
      success: async m => {
        if (!m.confirm) return;
        const r = await unfollow(_id);
        if (r && r.ok) wx.showToast({ title: '已取消', icon: 'none' });
        else wx.showToast({ title: '失败', icon: 'none' });
        this.loadFollows();
      },
    });
  },
  onPick(e) {
    const f = this.data.following.find(x => x._id === e.detail._id);
    if (!f) return;
    app.globalData.viewer = { openid: f.targetOpenid, nickName: f.alias || f.targetNickName || '薄荷账用户' };
    this.setData({ followsVisible: false });
    wx.switchTab({ url: '/pages/bills/bills' });
  },
  onMe() {
    app.globalData.viewer = null;
    this.setData({ followsVisible: false });
    wx.switchTab({ url: '/pages/bills/bills' });
  },

  // 原 onChooseAvatar / onNickname / updateUser / clearCache 不动
});
```

- [ ] **Step 4: Edit mine.wxml** — 在「分类管理」卡片后插入两个入口卡片

```xml
<!-- pages/mine/mine.wxml —— 在「分类管理」sec 之后、「设置」sec 之前插入 -->
  <view class="card sec">
    <view class="sec-title">关注与分享</view>
    <view class="set-row" bindtap="openShare">分享我的二维码</view>
    <view class="set-row" bindtap="openScan">扫一扫，关注别人</view>
    <view class="set-row" bindtap="openFollows">
      我的关注<text class="badge" wx:if="{{incoming.length}}">{{incoming.length}}</text>
    </view>
  </view>
```

并在 `mine.wxml` 末尾（`</view>` page-bg 之后）挂两个弹层：

```xml
  <share-modal visible="{{shareVisible}}" fileID="{{qrFileID}}"
    bind:close="closeShare"></share-modal>
  <follows-modal visible="{{followsVisible}}" incoming="{{incoming}}" following="{{following}}"
    bind:close="closeFollows" bind:approve="onApprove" bind:reject="onReject"
    bind:pick="onPick" bind:alias="onAlias" bind:unfollow="onUnfollow" bind:me="onMe"></follows-modal>
```

- [ ] **Step 5: Edit mine.json**

```json
<!-- pages/mine/mine.json -->
{ "usingComponents": { "share-modal": "./share-modal/share-modal", "follows-modal": "./follows-modal/follows-modal" } }
```

- [ ] **Step 6: Edit mine.wxss** — 加徽标样式

```css
/* pages/mine/mine.wxss 末尾追加 */
.badge { display: inline-block; margin-left: 6px; min-width: 16px; padding: 0 5px; height: 16px; line-height: 16px; text-align: center; font-size: 10px; color: #fff; background: #f0506e; border-radius: 8px; }
```

- [ ] **Step 7: Manual test (体验版双设备)**

完整流：A 分享→B 扫→A 收到请求→A 同意→B 关注列表出现 A→B 点 A→账单/统计标题变 `薄荷账（A）` 且只读→切回我恢复。改别名、取消关注逐项验证。

- [ ] **Step 8: Commit**

```bash
git add pages/mine
git commit -m "feat: mine 页分享/扫码/关注请求/关注列表 UI"
```

---

### Task 14: README 补关注功能说明 + 手测脚本

**Files:**
- Modify: `README.md`
- Create: `docs/manual-test-follow.md`

- [ ] **Step 1: README 功能/数据/云函数表补条目**

在 README「功能」列表加：
- 关注与分享：生成二维码分享，扫码发起关注请求，对方同意后只读查看其账单与统计，可在多个被关注者与"我"间切换。

在「云数据库」加 `follows` 集合表；在「云函数」表加 `shareQr`/`requestFollow`/`listFollows`/`approveFollow`/`rejectFollow`/`setAlias`/`unfollow` 行；在 `getBills`/`getStats` 行注明 `targetOpenid` 可选参。

- [ ] **Step 2: Write manual test script**

```markdown
# 关注与分享 手测脚本

## 前置
- 两个微信账号 A、B，均体验版登录。
- 所有 7 个新云函数 + 改造后的 getBills/getStats 已部署。
- 云数据库建 `follows` 集合，权限「仅创建者可读写」。

## 流程
1. A：我的 → 分享 → 见二维码图片 → 保存到相册成功。
2. B：我的 → 扫一扫 → 扫 A 二维码 → toast「已请求，待对方同意」。
3. A：我的 → 我的关注（入口有红点 1）→ 列出 B 的请求 → 点「同意」→ toast「已同意」。
4. B：我的 → 我的关注 → 「我的关注」列表出现 A（昵称=A 的 nickName）。
5. B 点 A 条目 → 跳账单页 → 标题「薄荷账（A）」→ 无 + 按钮、左滑失效、长按失效。
6. B 切到统计页 → 显示 A 的统计 → 标题「薄荷账（A）」。
7. B 点账单页「‹ 切回我」→ 标题「薄荷账（我）」→ 恢复可写。
8. B 长按 A 条目 → 改昵称「张三」→ 列表显示「张三」→ 切过去标题「薄荷账（张三）」。
9. B 点 A 条目右侧「取消」→ 确认 → 列表移除 A → 再切不到 A。

## 越权
- 未同意直接带 targetOpenid 调 getBills → 「未关注或未通过」。
- approveFollow 用非 target 的 _id → 「无权操作」。
```

- [ ] **Step 3: Commit**

```bash
git add README.md docs/manual-test-follow.md
git commit -m "docs: README 补关注功能与手测脚本"
```

---

## Self-Review（写完自检，已修正）

- **Spec coverage**：分享(T2,T13)、扫码请求(T3,T13)、审批(T4,T13)、关注列表/切换/改昵称/取消(T5,T6,T13)、只读查看(T7,T10,T11,T12)、标题切换(T9–T12) 均有对应任务。✓
- **Placeholder**：无 TBD/TODO；Task 4 rejectFollow 的笔误已在同任务给出正确版。✓
- **Type consistency**：`viewer` 形状 `{ openid, nickName }` 在 app/bills/stats/mine 一致；`parseFollowPayload`/`buildFollowPayload` 命名一致；云函数 `_id` 入参一致。✓
- **已修正**：Task 4 内联标注了 rejectFollow catch 块笔误并给出正确版本，实现时用正确版。
