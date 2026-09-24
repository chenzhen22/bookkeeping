# 数据埋点 + 关注分享卡片直达 实施计划

日期：2026-09-24　规格：`../specs/2026-09-24-track-and-follow-share-design.md`

TDD 顺序：先写失败测试（Red）→ 实现（Green）→ 接线页面。

## Task 1：track.js（TDD）

测试 `tests/track.test.js`：
- sanitizeProps 只保留 string/number/boolean，丢弃 object/null/undefined/NaN
- track 调用注入的 sender，参数为清洗后 (event, props)
- sender 抛异常不外泄（track 静默）
- _setSender 可替换/恢复

实现 `utils/track.js`：`sanitizeProps / track / _setSender`，默认 sender 走 `wx.reportAnalytics`（wx 未定义时静默）。

## Task 2：qr.js 关注分享路径（TDD）

测试追加到 `tests/qr.test.js`：
- buildFollowPath('oA', '小明') → '/pages/follow/follow?target=oA&nick=%E5%B0%8F%E6%98%8E'
- buildFollowPath nick 为空 → 不带 nick 参数
- parseFollowShareQuery：合法返回 {target, nick}；target 空/含 '/' / 非字符串 → null；nick 缺省 → ''
- 原 payload 函数回归不受影响

实现：`utils/qr.js` 增 `buildFollowPath / parseFollowShareQuery`。

## Task 3：关注确认页

- `app.json` pages 增加 `pages/follow/follow`
- `pages/follow/follow.json`：普通页（非 tabBar），标题「关注邀请」
- `follow.js`：onLoad 解析 query（非法→页面置无效态）；`onNickInput/onNickBlur` 经 `callCloud('login',{patch})` 保存昵称；`doFollow()` 校验昵称非空 → `requestFollow(target)` → 按返回 ok/error 给文案（成功/已申请过/对方未开放/自己）；埋点 `track('follow_request_sent')`（新增第 4 个事件，顺手校验链路）
- `follow.wxml/.wxss`：邀请人昵称 + 说明文案 + 昵称输入 + 主按钮；无效态展示

## Task 4：分享入口接线（mine 页）

- `mine.wxml`：关注与分享区新增「邀请好友关注我」行（`button open-type="share"` 包裹样式对齐 set-row）
- `mine.js`：`onShareAppMessage` —— 昵称未设置时兜底标题；path 用 `buildFollowPath(user 的 openid, nickName)`。openid 来源：`app.globalData.userInfo` 无 openid 字段（login 返回 user 含 _openid?）→ 兜底调 `callCloud('login')` 取 `r.openid`，缓存 globalData.myOpenid
- track('share_click', {page:'mine'})

## Task 5：埋点接线（bills/stats）

- `bills.js`：onSave 成功且 storage 无 `bohe_tracked_first_bill` → track('first_bill_success') + 置标记；maybeAskSubscribe accept → track('reminder_subscribed')；onShareAppMessage → track('share_click',{page:'bills'})
- `stats.js`：onShareAppMessage → track('share_click',{page:'stats'})；makePoster showShareImageMenu success → track('share_click',{page:'poster'})

## Task 6：回归与收尾

- `node --test tests/*.test.js` 全绿
- `node -c` 全部改动 JS
- commit（feat: 数据埋点 + 关注分享卡片直达）
