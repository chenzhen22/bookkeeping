# 薄荷账 · 关注与分享 设计规格

> 日期：2026-08-12
> 范围：在「我的」页新增分享/扫码/关注请求审批/关注列表与切换功能，并让账单、统计页可只读查看被关注者的数据。

## 1. 目标与背景

当前账单（`getBills`）与统计（`getStats`）云函数通过 `cloud.getWXContext().OPENID` 仅返回调用者本人的数据。本次新增"关注"机制：用户 A 扫用户 B 的二维码发起关注请求，B 同意后，A 可在账单/统计页只读查看 B 的支出数据，并能在"我"与多个被关注者之间切换。

仅记账支出方向不变，不引入收入/预算。

## 2. 用户流程

1. **分享**：我的 → 「分享」→ 云函数生成当前用户二维码图片（编码 `bohe:follow:<OPENID>`），弹层展示，可保存到相册。
2. **扫码请求**：我的 → 「扫一扫」→ `wx.scanCode` 得到 payload，解析出 `targetOpenid` → 调 `requestFollow` 创建 `pending` 关注记录 → 提示"已请求，待对方同意"。
3. **审批**：被扫方（B）我的 → 「关注请求」入口（有待处理时显示红点）→ 列出入站 pending 请求，可「同意 / 拒绝」。同意 → `status: accepted`。
4. **关注列表与切换**：我的 → 「我的关注」列表（accepted 出站关注）→ 可改备注昵称（alias）、可取消关注；点某条 → 设置全局 `viewer` 为该人并跳账单页。
5. **切回自己**：我的 → 列表顶部「我」条目（或账单页切换按钮）→ `viewer = null` → 账单/统计显示本人数据。
6. **只读查看他人**：账单页隐藏「记一笔」、禁用左滑删除与长按编辑；统计页正常显示对方统计。导航栏标题动态显示 `薄荷账（昵称）` 或 `薄荷账（我）`。

## 3. 数据模型

新增云数据库集合 **`follows`**（权限：仅创建者读写，所有写入在云函数内带 OPENID）：

| 字段 | 说明 |
| --- | --- |
| `_id` | 系统主键 |
| `followerOpenid` | 关注者 openid（A） |
| `targetOpenid` | 被关注者 openid（B） |
| `alias` | A 给 B 起的备注昵称，可改，不影响 B |
| `targetNickName` | B 同意时快照的昵称（A 端默认显示） |
| `targetAvatar` | B 同意时快照的头像 fileID |
| `status` | `pending` / `accepted` / `rejected` |
| `createdAt` | 创建时间（服务端 serverDate） |

唯一约束（应用层维护，非数据库层）：同一 `(followerOpenid, targetOpenid)` 只允许一条非 `rejected` 记录；`requestFollow` 先查重再写。

## 4. 云函数

### 4.1 新增

| 函数 | 入参 | 行为 |
| --- | --- | --- |
| `shareQr` | — | 用 `qrcode` npm 把 `bohe:follow:<OPENID>` 生成 PNG buffer → `cloud.uploadFile` 到 `qrcodes/<openid>.png`（按 openid 复用同一文件名，幂等）→ 返回 `{ fileID }` |
| `requestFollow` | `{ targetOpenid }` | 查 `follows` 是否已有 (follower=me, target=targetOpenid) 且 status≠rejected；有则幂等返回；否则插入 `pending` 记录。禁止 target=me |
| `listFollows` | — | 返回 `{ incoming: [pending 入站请求 + 请求者昵称/头像], following: [accepted 出站关注 + alias/快照] }` |
| `approveFollow` | `{ _id }` | 校验 target=me 且 status=pending → 置 accepted，快照本人昵称/头像到 `targetNickName/targetAvatar` |
| `rejectFollow` | `{ _id }` | 校验 target=me 且 status=pending → 置 rejected |
| `setAlias` | `{ _id, alias }` | 校验 follower=me 且 status=accepted → 更新 alias |
| `unfollow` | `{ _id }` | 校验 follower=me → 删除记录 |

所有"校验 X=me"均取 `cloud.getWXContext().OPENID` 比对，防止越权。

请求者昵称/头像来自 `users` 集合（login 云函数维护，含 `nickName`/`avatarUrl`）。

### 4.2 改造

`getBills` / `getStats` 入参增加可选 `targetOpenid`：
- 为空 → 维持现状（查本人，可读可写）
- 非空 → 查 `follows` 是否存在 (follower=caller, target=targetOpenid, status=accepted)；不存在则返回 `{ ok:false, error:'未关注或未通过' }`；存在则按 `_openid = targetOpenid` 查询 bills，其余逻辑不变

`saveBill` / `deleteBill` 不改：它们始终操作本人账单，前端在查看他人时禁用入口即可（后端不做跨用户写入）。

## 5. 前端

### 5.1 全局状态

`app.js` `globalData` 新增 `viewer: null`：
- `null` → 看自己
- `{ openid, nickName }` → 看某被关注者（nickName 取 alias||快照昵称）

### 5.2 `utils/db.js`

- `getBillsRange(start, end, targetOpenid?)`、`getStats(range, date, targetOpenid?)` 透传 target
- 新增 `shareQr()`、`requestFollow(targetOpenid)`、`listFollows()`、`approveFollow(id)`、`rejectFollow(id)`、`setAlias(id, alias)`、`unfollow(id)` 封装

### 5.3 `pages/mine`

在现有「分类管理」「设置」之间或之后新增四块：
- **分享**：按钮 → 调 `shareQr` → 弹层 `<image>` 显示二维码 + "保存到相册"按钮（`wx.saveImageToPhotosAlbum`，需 `scope.writePhotosAlbum`）
- **扫一扫**：按钮 → `wx.scanCode` → 解析 payload → `requestFollow` → toast
- **关注请求**：`incoming.length > 0` 时显示红点；点击展开列表，每条「同意 / 拒绝」
- **我的关注**：`following` 列表，每条显示头像/昵称/alias，长按或右侧按钮「改昵称」（`wx.showModal` editable）/「取消关注」；点击 → 设 `app.globalData.viewer` → `wx.switchTab` 到 bills
- 顶部加「我」条目，点击 → `viewer=null` → 跳 bills

`onShow` 调 `listFollows` 刷新。

### 5.4 `pages/bills` / `pages/stats`

- `onShow`：读 `app.globalData.viewer`，设本地 `viewer` 数据 → `wx.setNavigationBarTitle({ title: viewer ? '薄荷账（'+viewer.nickName+'）' : '薄荷账（我）' })`
- bills：`viewer != null` 时隐藏「记一笔」按钮、`bill-item` 禁用左滑与长按（组件加 `readOnly` 属性）
- bills/stats：`refresh` 调 db 时传 `viewer?.openid`
- 切换入口：账单页右上角加「切回我」按钮（仅 `viewer != null` 时显示，点击 → `viewer=null` 并刷新）；切换到「某个被关注者」从 mine 的关注列表点进。统计页同理在右上角加同款按钮。

### 5.5 组件

`bill-item` / `bill-card`：新增 `readOnly` 属性，为 true 时不渲染左滑删除手势与不响应长按。

## 6. 二维码载荷

格式：`bohe:follow:<openid>`。扫码端校验前缀后取 openid。非本格式 payload → toast"不是薄荷账二维码"。

## 7. 错误处理

- `requestFollow`：target=me → "不能关注自己"；payload 非法 → 提示
- 跨用户查询未通过关注校验 → bills/stats 显示空 + toast"未关注或对方未同意"
- 二维码生成/上传失败 → toast"二维码生成失败"
- 扫码权限/相册权限被拒 → 引导设置

## 8. 测试

纯函数/可独立测：
- `requestFollow` 幂等（已存在 pending 不重复写）
- `approveFollow` 越权（target≠me 拒绝）
- `getBills`/`getStats` 带 targetOpenid 时需 accepted 关注（mock 校验逻辑）

云函数主流程（生成二维码、扫码、审批、切换查看）靠体验版手测，列出手测脚本。

## 9. 不做（YAGNI）

- 不做双向/互关、粉丝列表（仅单向关注 + 入站请求）
- 不做实时推送（onShow 轮询 listFollows 即可）
- 不做二维码过期/刷新（按 openid 幂等静态）
- 不做对方账单的新增/编辑/删除（始终只读）
- 不做关注者数量统计/排行榜
