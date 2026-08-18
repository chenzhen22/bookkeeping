# 消息功能设计（方案 B：云中转暂存 + 本地为正式记录）

日期：2026-08-18
状态：已通过设计评审，待写实现计划

## 背景与目标

薄荷账目前已有关注体系（`follows` 集合，状态 `pending|accepted|rejected|cancelled`）。本次为**相互关注**的用户新增两类能力：

1. **聊天**：点「聊天」进入聊天框，可发送文字、表情、语音；聊天记录**本地保存**，可手动删除。
2. **小程序消息提醒（独立功能）**：给相互关注的人发送一条订阅消息提醒，提醒**内容自定义**。

两者相互独立：聊天消息发送**不**自动推送订阅消息；「提醒」是单独入口、单独动作。

## 方案选择记录

评估过的三个方案：
- 方案 A「提醒优先，纯本地」：实现最轻，但接收方在小程序内看不到完整聊天历史，非真正双向聊天。
- 方案 B「云中转暂存，双方都有本地历史」：✅ 选定。真正双向聊天、双方都有本地历史、语音可用、提醒内容可自定义、订阅配额耗尽时降级为下次打开自动拉取。
- 方案 C「不建消息集合，仅语音上云」：文字历史不对称、语音靠 URL 传参较脆弱。

方案 B 完全沿用现有架构：云函数自包含、co-located 纯逻辑模块、按 `OPENID` 鉴权、客户端不直连数据库。

## 入口与页面结构

- `app.json` tabBar 增加第 4 个 tab「消息」→ `pages/chats/chats`。
- `pages/chats`（会话列表页）：
  - 列出相互关注好友（昵称/头像快照）。
  - 每项显示：最后一条消息预览（来自本地存储）、未读条数（来自云端未投递计数）、时间。
  - 点一项进入 `pages/chat/chat` 聊天页。
  - 右上角「发提醒」按钮 → 选好友 + 输入自定义内容 → 发送订阅消息提醒（功能 2）。
- `pages/chat`（聊天页）：
  - 消息流：气泡左右（`out` 靠右、`in` 靠左）。
  - 底部输入栏：文字输入框 + 表情面板切换 + 语音录制按钮（长按录制）。
  - 长按消息删除单条；页面内「清空会话」清空该 peer 本地记录。
- 进入会话即触发 `pullMessages` 拉取对方发来的未投递消息并写入本地。

## 数据模型

### 新增集合 `messages`

权限：「仅创建者可读写」（默认安全）。但全部读写**经云函数 admin SDK** 调用，客户端直连被禁（沿用 `getBills`/`getStats` 模式）。

字段：
| 字段 | 类型 | 说明 |
| --- | --- | --- |
| `senderOpenid` | string | 发送方 openid |
| `receiverOpenid` | string | 接收方 openid |
| `type` | string | `text` \| `emoji` \| `voice` |
| `content` | string | 文字/emoji 文本；voice 时为空 |
| `voiceFileID` | string | 语音云存储 fileID；非 voice 为空 |
| `duration` | number | 语音秒数；非 voice 为 0 |
| `sentAt` | date | `db.serverDate()` |

投递后由 `pullMessages` 云函数**删除**云端记录（真正「中转邮局」，云端不长期留存）。

### `follows`（不改动）

相互关注判定 = 两条 `follows` 双向均 `accepted`：
- `followerOpenid=me && targetOpenid=peer && status=accepted`
- `followerOpenid=peer && targetOpenid=me && status=accepted`

## 云函数

各自自包含（每个文件夹独立上传部署），co-located 纯逻辑模块承担可单测决策，`index.js` 做 SDK glue + OPENID 鉴权。

### `listChats`
- 取我关注且 accepted 的 target 集合 A。
- 取关注我且 accepted 的 follower 集合 B。
- 交集 = 相互关注 peer 列表，附昵称/头像快照（沿用 `listFollows` 的快照回退查 users 逻辑）。
- 每个 peer 统计 `messages` 中 `receiverOpenid=me && senderOpenid=peer` 的未投递条数作为未读数。
- 返回 `{ ok, chats: [{ peerOpenid, nickName, avatarUrl, unread }] }`。
- 纯逻辑模块：`mutual.js`（或并入 listChats 的 logic 文件），`isMutual(outgoing, incoming)` 可单测。

### `sendMessage`（功能 1 发送）
- 校验相互关注（同上）。
- 校验消息：`type` 合法；`text`/`emoji` 内容长度上限（如 1000 字）；`voice` 必须带 `voiceFileID` 和 `duration`（≤60）。注：云存储 fileID 无法服务端强校验归属，仅做格式校验（低风险，本地记账场景可接受）。
- 插入 `messages`：`{ senderOpenid: OPENID, receiverOpenid: peer, type, content, voiceFileID, duration, sentAt: db.serverDate() }`。
- **不**推送订阅消息（提醒是独立功能）。
- 纯逻辑模块：`message-validate.js`，`validateMessage(input)` 可单测。

### `pullMessages`（功能 1 拉取）
- 校验相互关注。
- 取 `receiverOpenid=OPENID && senderOpenid=peer` 的未投递消息，按 `sentAt` 升序。
- 返回给客户端。
- 删除这些云端记录（投递完成，本地为正式记录）。
- 纯逻辑：排序/去重逻辑可单测。

### `sendReminder`（功能 2 独立提醒）
- 校验相互关注。
- 取接收方 openid。
- 组装订阅消息 data：自定义内容填入 `thing` 字段（≤20 字，超出截断；纯逻辑模块 `reminder-logic.js` 的 `buildReminderData(content)` 可单测）。
- 调用 `cloud.openapi.subscribeMessage.send({ touser, templateId, page, data, miniprogramState })`。
- `page` 深链到对应聊天页：`pages/chat/chat?peer=<peerOpenid>`。
- 配额不足 / 未授权（errcode 43101 等）→ 返回 `{ ok:false, error:'对方未授权或额度不足' }`，向发送方明确提示。
- 纯逻辑：内容截断/字段组装可单测。

## 客户端

### `utils/db.js` 新增封装
```
listChats()
sendMessage(payload)          // { peer, type, content?, voiceFileID?, duration? }
pullMessages(peerOpenid)
sendReminder(peerOpenid, content)
```

### `utils/` 新增
- `utils/voice.js`：`RecorderManager` 封装（start/stop/onStop → tempFilePath）、`uploadVoice(filePath)` → fileID、`playVoice(fileID)` → InnerAudioContext。
- `utils/emoji.js`：常用 emoji 数组（表情面板用）。

### 本地存储（`wx.setStorageSync`，10MB 上限）
- key：`chat:<peerOpenid>` → 数组 `[{ id, dir:'in'|'out', type, content, voiceFileID, duration, ts }]`。
- 每会话保留最近 200 条（FIFO 超出裁剪）。
- 会话列表最后一条预览从本地 key 派生；未读数由 `listChats` 提供。
- 删除：单条长按删（仅本地数组）、整会话清空（仅本地 key 删除）。云端记录已在 pull 时删除，无需再处理。

### `app.globalData` 扩展
- 不引入新全局态；聊天页直接用 `peer` 参数与本地存储交互。

## 微信平台约束（运营项 / 不可绕过）

1. **订阅消息模板**：需在小程序管理后台创建一个「消息提醒」模板（含 `thing` 自定义内容字段 + 跳转页），拿到 `template_id` 配入 `utils/` 常量（客户端与云函数各自内联，沿用 `bohe:follow:` 常量分置的做法）。
2. **接收方授权**：订阅消息必须由**接收方**用 `wx.requestSubscribeMessage` 授权（一次授权 = 可推 1 条）。设计：用户首次进入消息 tab / 聊天页时引导授权「允许接收消息提醒」以积累配额。接收方未授权 / 额度不足时，发送方收到明确提示。属平台限制，无法绕过。
3. **语音文件**：必须存云存储（无法本地化），本地只存 fileID 引用。录制 `wx.getRecorderManager`（AAC，≤60s）→ 上传 → fileID；播放 `wx.createInnerAudioContext({ src: fileID })`。

## 测试

沿用 `node --test tests/*.test.js`，纯逻辑模块单测：
- `tests/mutual.test.js`：相互关注判定。
- `tests/message-validate.test.js`：类型/长度/语音字段校验。
- `tests/reminder-logic.test.js`：内容截断与订阅消息字段组装。
- 云函数 glue（SDK 调用）不测。

## 取舍确认

- 投递后云端即删 → **本地为正式记录，重装会丢历史**（用户已确认接受）。
- 订阅消息接收方需主动授权、配额有限（用户已确认接受）。
- 语音文件必须存云存储，本地只存 fileID（用户已确认接受）。

## 范围

- 本次仅实现聊天（文字/表情/语音）+ 独立提醒。
- 不做：消息已读回执、撤回、转发、群聊、图片/视频消息、离线推送以外的实时通道。
