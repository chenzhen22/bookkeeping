# 关注请求显示微信名称 + 被关注开关

日期：2026-08-12

## 背景

关注请求列表（「我的」→ 关注 → 关注请求）里，请求者名字在很多情况下显示为占位文案「薄荷账用户」。原因是：云函数无法用 openid 反查微信昵称，`users.nickName` 只能由用户在「我的」页用 `<input type="nickname">` 填写。`requestFollow` 在建请求时把 `users.nickName` 快照进 `followerNickName`，若请求者从未填过昵称，快照为空，`listFollows` 回退到「薄荷账用户」。

同时，用户希望能关闭「被人关注」：关掉后，已关注自己的人立即不能再看自己的账单，新的关注请求也被拒。

## 目标

1. 关注请求里显示请求者的微信昵称，而不是占位文案。
2. 新增「允许被人关注」开关；关闭后取消既有的被人关注关系，并拒绝新的关注请求。

## 设计

### 功能 1：请求者微信名称

**根因修复**：确保请求者在发起关注前已填昵称。云函数已会快照，缺的只是强制。

- `mine.js openScan`：扫码前检查 `app.globalData.userInfo.nickName`。为空则打开新组件 `nickname-modal`（遮罩 + 抽屉，内含 `<input type="nickname">` 与「确认」）。确认时走现有 `updateUser({ nickName })`（`login` patch 路径）保存，关闭弹窗，并在同一手势内继续 `wx.scanCode`。已有昵称则直接扫码。这样 `requestFollow` 的 `followerNickName` 快照恒为真名。
- 占位文案 `薄荷账用户` → `微信用户`，出现在 `listFollows`、`follow-row.wxml`、`mine.js` 视图回退。仅作兜底；有门控后很少触发。

### 功能 2：被关注开关

- `users.allowFollow`：布尔，缺省视为 `true`。
- 「我的」关注与分享区：`<switch>` 行「允许被人关注」，`checked="{{user.allowFollow !== false}}"`。`onAllowFollow` 调 `setAllowFollow(allow)`。
- 新云函数 `setAllowFollow({ allow })`：用 `OPENID` 鉴权，更新自己 `users` 文档的 `allowFollow`。当 `allow === false` 时，同时把自己作为 target 的所有 follows 取消：`pending` → `rejected`，`accepted` → `cancelled`。返回 `{ ok: true, cancelledCount }`。
- `requestFollow`：读取 target 的 `users` 文档，把 `targetAllowFollow` 传入 `decideRequest`。为 `false` 则 `{ insert: false, reason: '对方未开启被关注' }`，不建文档。客户端 toast 显示该错误。
- `decideRequest(existing, meOpenid, targetOpenid, targetAllowFollow = true)`：新增参数与测试用例。纯逻辑，保持单测。
- `getBills`/`getStats`：不改。已要求 `status==='accepted'`；`cancelled` 自然阻断访问。
- `utils/db.js`：新增 `setAllowFollow`。
- 重新打开开关：只置位 `allowFollow=true`。已取消的 follows 不自动恢复，需重新请求（避免无声重新暴露数据）。

### 边界

- 关掉开关时，若有人正以 viewer 身份查看我的账单，其下一次 `getBills` 返回「未关注或未通过」，账单页显示空。可接受。
- `requestFollow` 拒绝时不建 pending 文档，因此不会在被关注方留下待处理条目。
- `listFollows` 的 `following` 查 `accepted`、`incoming` 查 `pending`，`cancelled`/`rejected` 都不在其中，无需改过滤。

## 涉及文件

- `cloudfunctions/setAllowFollow/index.js`（新）+ 目录
- `cloudfunctions/requestFollow/index.js`、`requestFollow/request-logic.js`
- `tests/request-logic.test.js`
- `cloudfunctions/listFollows/index.js`（占位文案）
- `pages/mine/nickname-modal/*`（新组件）
- `pages/mine/mine.js`、`mine.wxml`、`mine.wxss`
- `pages/mine/follow-row/follow-row.wxml`
- `utils/db.js`

## 测试

- `node --test tests/request-logic.test.js`：新增「对方未开启被关注不插入」用例。
- `node -c` 语法检查改动文件。
- 微信开发者工具手动验证：未填昵称扫码触发弹窗；开关关闭后关注者看不到账单、新请求被拒。
