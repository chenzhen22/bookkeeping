# 关注请求显示微信名称 + 被关注开关 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 让关注请求显示请求者微信昵称而非占位文案；新增「允许被人关注」开关，关闭后取消既有人关注、拒绝新请求。

**Architecture:** 纯逻辑 `decideRequest` 增加 `targetAllowFollow` 参数并单测；`requestFollow` 读取 target 的 `users.allowFollow` 传入；新云函数 `setAllowFollow` 置位并取消既有人关注（pending→rejected、accepted→cancelled）；客户端在扫码前用 `nickname-modal` 强制补填微信昵称。

**Tech Stack:** 微信小程序 + 云开发（wx-server-sdk ~2.6.3），Node `--test` 单测。

## Global Constraints

- 金额整分，不在本改动范围。
- 云函数不能跨文件夹 require；每个云函数自带 `package.json`，依赖 `wx-server-sdk: ~2.6.3`。
- 鉴权一律用 `cloud.getWXContext().OPENID`，不信任客户端传的 openid。
- 代码风格：2 空格缩进、无分号、中文注释。
- `getBills`/`getStats` 已要求 `status==='accepted'`，`cancelled` 天然阻断，无需改。

---

### Task 1: decideRequest 增加 targetAllowFollow 参数（TDD）

**Files:**
- Modify: `cloudfunctions/requestFollow/request-logic.js`
- Test: `tests/request-logic.test.js`

**Interfaces:**
- Produces: `decideRequest(existing, meOpenid, targetOpenid, targetAllowFollow = true)` → `{ insert: boolean, reason?: string }`。`targetAllowFollow === false` 时返回 `{ insert: false, reason: '对方未开启被关注' }`。

- [ ] **Step 1: 写失败测试**

在 `tests/request-logic.test.js` 末尾追加：

```js
test('对方未开启被关注不插入', () => {
  const r = decideRequest([], 'oA', 'oB', false);
  assert.strictEqual(r.insert, false);
  assert.match(r.reason, /未开启/);
});

test('对方开启被关注可插入', () => {
  assert.strictEqual(decideRequest([], 'oA', 'oB', true).insert, true);
  assert.strictEqual(decideRequest([], 'oA', 'oB').insert, true);
});
```

- [ ] **Step 2: 运行测试确认失败**

Run: `node --test tests/request-logic.test.js`
Expected: 两个新用例 FAIL（`insert` 为 true / reason 不匹配）。

- [ ] **Step 3: 实现**

替换 `cloudfunctions/requestFollow/request-logic.js` 为：

```js
function decideRequest(existing, meOpenid, targetOpenid, targetAllowFollow = true) {
  if (!meOpenid || !targetOpenid) return { insert: false, reason: '参数缺失' };
  if (meOpenid === targetOpenid) return { insert: false, reason: '不能关注自己' };
  if (targetAllowFollow === false) return { insert: false, reason: '对方未开启被关注' };
  const active = (existing || []).find(d => d.status === 'pending' || d.status === 'accepted');
  if (active) return { insert: false, reason: active.status === 'accepted' ? '已关注' : '已请求' };
  return { insert: true };
}
module.exports = { decideRequest };
```

- [ ] **Step 4: 运行测试确认通过**

Run: `node --test tests/request-logic.test.js`
Expected: 全部 PASS（含原有 6 个 + 新增 2 个）。

- [ ] **Step 5: 提交**

```bash
git add cloudfunctions/requestFollow/request-logic.js tests/request-logic.test.js
git commit -m "feat: decideRequest 增加 targetAllowFollow 拒绝未开启被关注"
```

---

### Task 2: requestFollow 读取 target 的 allowFollow

**Files:**
- Modify: `cloudfunctions/requestFollow/index.js`

**Interfaces:**
- Consumes: `decideRequest(existing, meOpenid, targetOpenid, targetAllowFollow)`（Task 1）。
- Produces: `requestFollow({ targetOpenid })` → 当 target `allowFollow===false` 返回 `{ ok: false, error: '对方未开启被关注' }`，不建文档。

- [ ] **Step 1: 实现**

替换 `cloudfunctions/requestFollow/index.js` 为：

```js
const cloud = require('wx-server-sdk');
const { decideRequest } = require('./request-logic.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { targetOpenid } = event || {};
  // 查既有（follower=me, target=target），rejected 也查出来供判断
  const q = await db.collection('follows')
    .where({ followerOpenid: OPENID, targetOpenid }).get();
  // 读取 target 的 allowFollow（缺省视为 true）
  const targetU = (await db.collection('users').where({ _openid: targetOpenid }).get()).data[0] || {};
  const targetAllowFollow = targetU.allowFollow !== false;
  const decision = decideRequest(q.data, OPENID, targetOpenid, targetAllowFollow);
  if (!decision.insert) return { ok: false, error: decision.reason };
  // 快照请求者微信昵称/头像，供被关注方显示
  const u = (await db.collection('users').where({ _openid: OPENID }).get()).data[0] || {};
  await db.collection('follows').add({
    data: {
      followerOpenid: OPENID,
      targetOpenid,
      alias: '',
      targetNickName: '',
      targetAvatar: '',
      followerNickName: u.nickName || '',
      followerAvatar: u.avatarUrl || '',
      status: 'pending',
      createdAt: db.serverDate(),
    },
  });
  return { ok: true };
};
```

- [ ] **Step 2: 语法检查**

Run: `node -c cloudfunctions/requestFollow/index.js`
Expected: 无输出（语法正确）。

- [ ] **Step 3: 提交**

```bash
git add cloudfunctions/requestFollow/index.js
git commit -m "feat: requestFollow 拒绝未开启被关注的 target"
```

---

### Task 3: setAllowFollow 云函数

**Files:**
- Create: `cloudfunctions/setAllowFollow/index.js`
- Create: `cloudfunctions/setAllowFollow/package.json`

**Interfaces:**
- Produces: `setAllowFollow({ allow: boolean })` → `{ ok: true, allowFollow, cancelledCount }`。`allow===false` 时取消我作为 target 的全部 follows（pending→rejected、accepted→cancelled）。

- [ ] **Step 1: 实现**

创建 `cloudfunctions/setAllowFollow/package.json`：

```json
{ "name": "setAllowFollow", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

创建 `cloudfunctions/setAllowFollow/index.js`：

```js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  if (!OPENID) return { ok: false, error: '无用户上下文' };
  const { allow } = event || {};
  if (typeof allow !== 'boolean') return { ok: false, error: '参数缺失' };

  const u = (await db.collection('users').where({ _openid: OPENID }).get()).data[0];
  if (!u) return { ok: false, error: '用户不存在' };
  await db.collection('users').doc(u._id).update({ data: { allowFollow: allow } });

  let cancelledCount = 0;
  if (allow === false) {
    // 我作为 target：pending → rejected
    const pend = (await db.collection('follows')
      .where({ targetOpenid: OPENID, status: 'pending' }).get()).data;
    for (const d of pend) {
      await db.collection('follows').doc(d._id).update({ data: { status: 'rejected' } });
    }
    // accepted → cancelled（getBills/getStats 要求 accepted，cancelled 天然阻断）
    const acc = (await db.collection('follows')
      .where({ targetOpenid: OPENID, status: 'accepted' }).get()).data;
    for (const d of acc) {
      await db.collection('follows').doc(d._id).update({ data: { status: 'cancelled' } });
    }
    cancelledCount = pend.length + acc.length;
  }
  return { ok: true, allowFollow: allow, cancelledCount };
};
```

- [ ] **Step 2: 语法检查**

Run: `node -c cloudfunctions/setAllowFollow/index.js`
Expected: 无输出。

- [ ] **Step 3: 提交**

```bash
git add cloudfunctions/setAllowFollow
git commit -m "feat: 新增 setAllowFollow 云函数（被关注开关 + 取消既有人关注）"
```

---

### Task 4: utils/db.js 增加 setAllowFollow 包装

**Files:**
- Modify: `utils/db.js`

**Interfaces:**
- Produces: `setAllowFollow(allow: boolean) => Promise<{ok, allowFollow, cancelledCount}>`。

- [ ] **Step 1: 实现**

在 `utils/db.js` 中，`unfollow` 行下方追加：

```js
const setAllowFollow = (allow) => callCloud('setAllowFollow', { allow });
```

并把 `module.exports` 改为加入 `setAllowFollow`：

```js
module.exports = {
  callCloud, getBillsRange, getStats, saveBill, deleteBill,
  shareQr, requestFollow, listFollows, approveFollow, rejectFollow, setAlias, unfollow, setAllowFollow,
};
```

- [ ] **Step 2: 语法检查**

Run: `node -c utils/db.js`
Expected: 无输出（`wx` 全局未解析属正常）。

- [ ] **Step 3: 提交**

```bash
git add utils/db.js
git commit -m "feat: db 增加 setAllowFollow 包装"
```

---

### Task 5: 占位文案 薄荷账用户 → 微信用户

**Files:**
- Modify: `cloudfunctions/listFollows/index.js`
- Modify: `pages/mine/follow-row/follow-row.wxml`
- Modify: `pages/mine/mine.js`

**Interfaces:** 无新接口；纯文案兜底。

- [ ] **Step 1: 改 listFollows**

`cloudfunctions/listFollows/index.js` 第 30 行：

```js
        nickName: d.followerNickName || (userMap[d.followerOpenid] || {}).nickName || '微信用户',
```

- [ ] **Step 2: 改 follow-row**

`pages/mine/follow-row/follow-row.wxml` 第 10 行：

```xml
    <text class="nm">{{item.alias || item.targetNickName || '微信用户'}}</text>
```

- [ ] **Step 3: 改 mine.js viewer 回退**

`pages/mine/mine.js` 第 121 行：

```js
    app.globalData.viewer = { openid: f.targetOpenid, nickName: f.alias || f.targetNickName || '微信用户' };
```

- [ ] **Step 4: 语法检查**

Run: `node -c cloudfunctions/listFollows/index.js && node -c pages/mine/mine.js`
Expected: 无输出。

- [ ] **Step 5: 提交**

```bash
git add cloudfunctions/listFollows/index.js pages/mine/follow-row/follow-row.wxml pages/mine/mine.js
git commit -m "ui: 关注占位文案 薄荷账用户 → 微信用户"
```

---

### Task 6: nickname-modal 组件

**Files:**
- Create: `pages/mine/nickname-modal/nickname-modal.js`
- Create: `pages/mine/nickname-modal/nickname-modal.wxml`
- Create: `pages/mine/nickname-modal/nickname-modal.wxss`
- Create: `pages/mine/nickname-modal/nickname-modal.json`

**Interfaces:**
- Properties: `visible: Boolean`。
- Events: `close`、`confirm({ value: string })`。
- 说明：`<input type="nickname">` 的微信建议昵称在 `bindblur` 的 `e.detail.value` 取得（与 mine 页一致）。

- [ ] **Step 1: 实现 js**

`pages/mine/nickname-modal/nickname-modal.js`：

```js
Component({
  properties: {
    visible: { type: Boolean, value: false }
  },
  data: { value: '' },
  methods: {
    onClose() { this.triggerEvent('close'); },
    onBlur(e) { this.setData({ value: e.detail.value }); },
    onConfirm() {
      const v = (this.data.value || '').trim();
      if (!v) { wx.showToast({ title: '请先填写昵称', icon: 'none' }); return; }
      this.triggerEvent('confirm', { value: v });
    }
  }
});
```

- [ ] **Step 2: 实现 wxml**

`pages/mine/nickname-modal/nickname-modal.wxml`：

```xml
<view class="mask" wx:if="{{visible}}" bindtap="onClose">
  <view class="box" catchtap="">
    <view class="title">设置昵称</view>
    <view class="sub">关注别人前请填写你的微信昵称，方便对方识别你。</view>
    <input class="nick-input" type="nickname" placeholder="点击填写微信昵称" bindblur="onBlur" />
    <view class="actions">
      <view class="btn ok" bindtap="onConfirm">确定并继续</view>
      <view class="btn ghost" bindtap="onClose">取消</view>
    </view>
  </view>
</view>
```

- [ ] **Step 3: 实现 wxss**

`pages/mine/nickname-modal/nickname-modal.wxss`：

```css
.mask { position: fixed; inset: 0; background: rgba(0,0,0,.45); z-index: 100; display: flex; align-items: center; justify-content: center; }
.box { background: #fff; width: 80%; border-radius: 14px; padding: 18px 16px 14px; }
.title { font-size: 15px; font-weight: 600; margin-bottom: 6px; }
.sub { font-size: 12px; color: #9aa5b1; margin-bottom: 12px; line-height: 1.5; }
.nick-input { border: 1px solid #e0e6eb; border-radius: 8px; padding: 10px; font-size: 14px; margin-bottom: 14px; }
.actions { display: flex; justify-content: flex-end; }
.btn { font-size: 13px; padding: 6px 14px; border-radius: 6px; margin-left: 8px; }
.btn.ok { background: #3eb575; color: #fff; }
.btn.ghost { background: #eef2f5; color: #5a6b73; }
```

- [ ] **Step 4: 实现 json**

`pages/mine/nickname-modal/nickname-modal.json`：

```json
{ "component": true, "usingComponents": {} }
```

- [ ] **Step 5: 语法检查**

Run: `node -c pages/mine/nickname-modal/nickname-modal.js`
Expected: 无输出。

- [ ] **Step 6: 提交**

```bash
git add pages/mine/nickname-modal
git commit -m "feat: 新增 nickname-modal 组件（扫码前补填微信昵称）"
```

---

### Task 7: mine.js 扫码前昵称门控 + 接线

**Files:**
- Modify: `pages/mine/mine.js`
- Modify: `pages/mine/mine.wxml`
- Modify: `pages/mine/mine.json`

**Interfaces:**
- Consumes: `nickname-modal`（Task 6）、`updateUser`（现有）。
- 逻辑：`openScan` 检查 `app.globalData.userInfo.nickName`，为空则开 `nickname-modal`；确认后保存昵称再 `doScan`。

- [ ] **Step 1: mine.js 拆分 openScan 为 doScan**

在 `pages/mine/mine.js` 中，把现有 `openScan`（第 60-75 行）改为：

```js
  openScan() {
    if (!app.globalData.userInfo || !app.globalData.userInfo.nickName) {
      this.setData({ nickVisible: true });
      return;
    }
    this.doScan();
  },
  doScan() {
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
      fail: () => {}
    });
  },
  onNickClose() { this.setData({ nickVisible: false }); },
  async onNickConfirm(e) {
    this.setData({ nickVisible: false });
    await this.updateUser({ nickName: e.detail.value });
    if (app.globalData.userInfo && app.globalData.userInfo.nickName) this.doScan();
  },
```

并在 `data` 中加入 `nickVisible: false`：

```js
  data: {
    user: { nickName: '', avatarUrl: '' },
    categories: [],
    incoming: [],
    following: [],
    shareVisible: false,
    qrFileID: '',
    followsVisible: false,
    nickVisible: false
  },
```

- [ ] **Step 2: mine.wxml 接线 nickname-modal**

在 `pages/mine/mine.wxml` 末尾（`<follows-modal ...>` 之后）追加：

```xml
<nickname-modal visible="{{nickVisible}}"
  bind:close="onNickClose" bind:confirm="onNickConfirm"></nickname-modal>
```

- [ ] **Step 3: mine.json 注册组件**

把 `pages/mine/mine.json` 改为：

```json
{ "usingComponents": { "share-modal": "./share-modal/share-modal", "follows-modal": "./follows-modal/follows-modal", "nickname-modal": "./nickname-modal/nickname-modal" } }
```

- [ ] **Step 4: 语法检查**

Run: `node -c pages/mine/mine.js`
Expected: 无输出。

- [ ] **Step 5: 提交**

```bash
git add pages/mine/mine.js pages/mine/mine.wxml pages/mine/mine.json
git commit -m "feat: 扫码关注前强制补填微信昵称"
```

---

### Task 8: 被关注开关 UI

**Files:**
- Modify: `pages/mine/mine.js`
- Modify: `pages/mine/mine.wxml`
- Modify: `pages/mine/mine.wxss`

**Interfaces:**
- Consumes: `setAllowFollow`（Task 4）。
- 逻辑：开关变化即调 `setAllowFollow`，乐观更新本地、失败回滚；关闭后刷新 follows 列表。

- [ ] **Step 1: mine.js 引入 setAllowFollow + 处理器**

在 `pages/mine/mine.js` 第 1 行 require 中加入 `setAllowFollow`：

```js
const { callCloud, shareQr, requestFollow, listFollows, approveFollow, rejectFollow, setAlias, unfollow, setAllowFollow } = require('../../utils/db.js');
```

在 `clearCache` 之前追加：

```js
  async onAllowFollow(e) {
    const allow = e.detail.value;
    const prev = this.data.user && this.data.user.allowFollow !== false;
    // 乐观更新
    const user = { ...this.data.user, allowFollow: allow };
    this.setData({ user });
    app.globalData.userInfo = user;
    try {
      const r = await setAllowFollow(allow);
      if (r && r.ok) {
        wx.showToast({ title: allow ? '已开启被关注' : '已关闭被关注', icon: 'none' });
        this.loadFollows();
      } else {
        wx.showToast({ title: (r && r.error) || '失败', icon: 'none' });
        this.setData({ user: { ...this.data.user, allowFollow: prev } });
      }
    } catch (err) {
      wx.showToast({ title: '失败', icon: 'none' });
      this.setData({ user: { ...this.data.user, allowFollow: prev } });
    }
  },
```

- [ ] **Step 2: mine.wxml 加入开关行**

在 `pages/mine/mine.wxml` 的「关注与分享」section（`<view class="card sec">` 内含「分享我的二维码」那块），在 `<view class="set-row" bindtap="openFollows">...</view>` 之后、`</view>` 之前加入：

```xml
    <view class="set-row switch-row">
      <text>允许被人关注</text>
      <switch checked="{{user.allowFollow !== false}}" bindchange="onAllowFollow" />
    </view>
```

- [ ] **Step 3: mine.wxss 加样式**

在 `pages/mine/mine.wxss` 末尾追加：

```css
.switch-row { display: flex; justify-content: space-between; align-items: center; }
```

- [ ] **Step 4: 语法检查**

Run: `node -c pages/mine/mine.js`
Expected: 无输出。

- [ ] **Step 5: 提交**

```bash
git add pages/mine/mine.js pages/mine/mine.wxml pages/mine/mine.wxss
git commit -m "feat: 我的页新增「允许被人关注」开关"
```

---

## Self-Review

- **Spec coverage:** 功能1（请求者微信名称）→ Task 1-2（拒绝逻辑）+ Task 5（占位）+ Task 6-7（昵称门控）。功能2（开关）→ Task 1-2（请求侧拒绝）+ Task 3-4（云函数+包装）+ Task 8（UI）。getBills/getStats 不改已覆盖说明。✓
- **Placeholder scan:** 无 TBD/TODO；每步含完整代码与命令。✓
- **Type consistency:** `decideRequest` 第四参数 `targetAllowFollow` 在 Task 1 定义、Task 2 调用一致；`setAllowFollow(allow)` 在 Task 3/4/8 签名一致；`nickname-modal` 的 `confirm({value})` 事件在 Task 6 定义、Task 7 `onNickConfirm(e.detail.value)` 一致。✓

---

## 部署提醒（实现完成后人工执行）

- 微信开发者工具右键 `cloudfunctions/setAllowFollow` → 「上传并部署：云端安装依赖」。
- `cloudfunctions/requestFollow` 改过，需重新部署。
- `cloudfunctions/listFollows` 改过，需重新部署。
