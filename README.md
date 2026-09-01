# 薄荷账

> 清爽极简的日常支出记账微信小程序。按事项随手记一笔，按日 / 月 / 年查看支出统计与分类占比。只记支出、专注纯粹，无广告打扰。

基于**微信云开发**（云函数 + 云数据库）实现，无需自建后端，数据按 `openid` 隔离，每个用户只能看到自己的账单。

## 📱 体验小程序

微信扫码，或在微信中搜索「**薄荷账**」即可使用：

<p align="center">
  <img src="assets/miniapp-qr.jpg" alt="薄荷账小程序码" width="220" />
</p>

> 扫码进入体验版 / 线上版（视小程序审核发布状态而定）。

## 功能

- **随手记一笔**：金额、分类、备注、日期，内置数字键盘组件
- **账单列表**：按日翻阅，左滑露出编辑/删除（只读查看他人时禁用滑动）
- **统计报表**：按日 / 月 / 年查看支出总额、分类占比与趋势图
- **分类管理**：内置 8 类支出（餐饮 / 交通 / 购物 / 住房 / 娱乐 / 医疗 / 学习 / 其他）
- **关注与分享**：生成个人二维码分享，扫码发起关注请求（双方均需先设置「薄荷账昵称」，请求里带上昵称）；对方同意后只读查看其账单与统计，导航栏标题变为「薄荷账（昵称）」。可在多个被关注者与「我」间切换，账单/统计底部显示「xx的账单」+ 切回我入口，关注列表左滑可改备注或取消关注。「我的」可开关「允许被人关注」——关闭后既有人关注立即失效、新请求被拒
- **我的**：微信头像昵称授权（昵称可一键填微信昵称）、分类查看、允许被人关注开关、清除缓存、关于
- **互关好友聊天**：相互关注的好友可发送文字 / 表情消息；「消息」tab 列出会话并按最新消息时间排序，每会话显示未读数、最后一条预览与时间（今天显示时分、昨天、本周周几、更早显示日期）；进入会话自动滚到最底部，默认展示最近 15 条，顶部「加载更多」往上再拉 15 条并锚定位置；每条消息上方显示秒级时间，按日归组——每天第一条消息上方居中显示日期分隔条（如 `2026-08-21`）；底部「消息」tab 有未读数字角标，进会话拉取后同步清除

> 仅记录支出，不涉及收入、预算、虚拟支付与交易。

## 技术栈

- 微信小程序原生开发（WXML / WXSS / JS），`style: v2` 适配新基础库
- 微信云开发：云函数（`wx-server-sdk`）+ 云数据库
- 金额以**整数分**为内部单位，避免浮点误差
- 单元测试：`node:test`（纯函数逻辑，不依赖小程序运行时）

## 目录结构

```
.
├── app.js / app.json / app.wxss     # 小程序入口与全局配置
├── pages/                           # 页面（tabBar）
│   ├── bills/                       # 账单页
│   ├── stats/                       # 统计页
│   ├── mine/                        # 我的页
│   ├── chats/                       # 消息会话列表
│   └── chat/                        # 单人聊天页
├── components/                      # 自定义组件
│   ├── bill-card / bill-item        # 账单卡片
│   ├── chart/                       # 统计图表
│   └── numpad/                      # 数字键盘
├── cloudfunctions/                  # 云函数
│   ├── login/                       # 登录，拿 openid + 昵称/头像
│   ├── getBills/                    # 按时间范围查询账单
│   ├── getStats/                    # 汇总额 / 分类 / 趋势
│   ├── saveBill/                    # 新增 / 编辑账单（含校验）
│   ├── deleteBill/                  # 删除账单（校验归属）
│   ├── shareQr/                     # 生成关注二维码
│   ├── requestFollow/               # 发起关注请求（幂等）
│   ├── listFollows/                 # 汇总关注请求与关注列表
│   ├── approveFollow/ / rejectFollow/  # 审批关注请求
│   ├── setAlias/ / unfollow/        # 改备注 / 取消关注
│   ├── setAllowFollow/              # 被关注开关 + 取消既有人关注
│   ├── listChats/                   # 互关好友会话列表 + 每会话未读数
│   ├── sendMessage/                 # 发送文字/表情消息（校验互关，写入信箱）
│   ├── pullMessages/                # 拉取某好友发来的未投递消息并删除云端
│   └── sendReminder/                # 订阅消息推送提醒
├── constants/categories.js          # 内置支出分类
├── utils/                           # 工具函数
│   ├── db.js                        # 云函数调用封装
│   ├── date.js                      # 日 / 月 / 年范围
│   ├── format.js                    # 金额、月份格式化
│   ├── qr.js                        # 二维码载荷 build/parse
│   ├── chat-time.js                 # 聊天时间格式化 / 按日归组 / 分页切片
│   ├── chat-store.js                # 本地会话存储与去重
│   ├── msg-badge.js                 # 「消息」tab 未读角标刷新
│   └── emoji.js                     # 内置表情
├── tests/                           # 单元测试
└── assets/logo.svg                  # Logo
```

## 云数据库

仅一个集合：

**`bills`** —— 账单

| 字段 | 说明 |
| --- | --- |
| `_id` | 系统主键 |
| `_openid` | 用户标识，云函数注入，按此隔离数据 |
| `amount` | 金额，整数分（如 2850 = 28.50 元） |
| `category` | 分类 key，如 `food` / `transport` |
| `note` | 备注 |
| `date` | 账单日期 |
| `createTime` | 创建时间（服务端时间） |

权限规则：云数据库默认设为「仅创建者可读写」即可，所有写入均在云函数中带上当前 `OPENID`，删除/编辑前会二次校验归属。

**`follows`** —— 关注关系与请求

| 字段 | 说明 |
| --- | --- |
| `_id` | 系统主键 |
| `followerOpenid` | 关注者 openid（A） |
| `targetOpenid` | 被关注者 openid（B） |
| `alias` | A 给 B 起的备注昵称，可改，不影响 B |
| `targetNickName` / `targetAvatar` | B 同意时快照的 B 昵称 / 头像 |
| `followerNickName` / `followerAvatar` | A 发起请求时快照的 A 昵称 / 头像 |
| `status` | `pending` / `accepted` / `rejected` / `cancelled` |
| `createdAt` | 创建时间 |

`getBills` / `getStats` 带 `targetOpenid` 时，云函数先校验 `follows` 存在 `accepted` 记录，再按被关注者的 `_openid` 查询，实现只读查看他人账单。

**`messages`** —— 消息信箱（投递后即删，仅存未读）

| 字段 | 说明 |
| --- | --- |
| `_id` | 系统主键 |
| `senderOpenid` | 发送者 openid |
| `receiverOpenid` | 接收者 openid |
| `type` | 消息类型：`text` / `emoji`（语音已移除） |
| `content` | 文本内容 |
| `sentAt` | 发送时间（服务端时间） |

模型为「信箱」：`sendMessage` 写入一条待投递记录，`pullMessages` 拉取后立即从云端删除（消息只保留在接收端本地存储）。`listChats` 汇总 `receiverOpenid=我` 的未投递数作为未读数，`sendMessage`/`pullMessages` 均校验双方互关（`follows` 双向 `accepted`）。

**`users`** —— 用户资料

| 字段 | 说明 |
| --- | --- |
| `_openid` | 用户标识 |
| `nickName` | 薄荷账昵称（「我的」页设置，可一键填微信昵称） |
| `avatarUrl` | 头像 |
| `allowFollow` | 是否允许被人关注，缺省视为 `true`；为 `false` 时 `requestFollow` 拒绝、`setAllowFollow` 取消既有人关注 |

## 云函数

| 函数 | 入参 | 作用 |
| --- | --- | --- |
| `login` | — | 返回当前用户 `{ openid, user }` |
| `getBills` | `{ start, end, targetOpenid? }` ISO 时间 | 按区间倒序拉取账单（上限 500）；带 `targetOpenid` 需已通过关注 |
| `getStats` | `{ range, start, end, targetOpenid? }` range∈`day/month/year` | 返回 `total`/`count`/`byCategory`/`bills`；区间由调用端按本地时区算好传入，趋势由前端分桶 |
| `saveBill` | 账单字段（含 `_id` 则更新） | 校验后写入，单笔上限 1000 万元 |
| `deleteBill` | `{ _id }` | 校验归属后删除 |
| `shareQr` | — | 生成 `bohe:follow:<openid>` 二维码并上传云存储，返回 `fileID` |
| `requestFollow` | `{ targetOpenid }` | 幂等创建 `pending` 关注请求，禁自关注；快照请求者薄荷账昵称/头像；对方未开启被关注则拒绝 |
| `listFollows` | — | 返回 `{ incoming, following }`，入站请求附请求者昵称/头像 |
| `approveFollow` / `rejectFollow` | `{ _id }` | 校验 `target=me` 后改 `status`，approve 快照本人昵称/头像 |
| `setAlias` | `{ _id, alias }` | 校验 `follower=me` 且 `accepted` 后改备注 |
| `unfollow` | `{ _id }` | 校验 `follower=me` 后删除记录 |
| `setAllowFollow` | `{ allow }` | 设置本人 `users.allowFollow`；关闭时取消自己作为 target 的全部 follows（pending→rejected、accepted→cancelled） |
| `listChats` | — | 返回互关好友会话列表，每会话附昵称/头像与未读数（`messages` 中 `receiverOpenid=我` 的未投递数） |
| `sendMessage` | `{ peer, type, content }` type∈`text/emoji` | 校验互关后写入 `messages` 信箱（语音已移除，`voice` 不再接受） |
| `pullMessages` | `{ peer }` | 拉取某好友发来的未投递消息并删除云端记录（投递后即删，仅存本地） |
| `sendReminder` | `{ peer, content }` | 发送订阅消息提醒（需对方已授权订阅模板） |

`saveBill` 的校验逻辑在 `cloudfunctions/saveBill/validateBill.js`，金额必须为正整数分、不超上限、必须有分类与有效日期。

## 本地开发

### 前置要求

- [微信开发者工具](https://developers.weixin.qq.com/miniprogram/dev/devtools/download.html)（稳定版）
- 已注册小程序账号并拿到 AppID（本项目 AppID 已写入 `project.config.json`）
- 开通**云开发**环境

### 步骤

1. 用微信开发者工具导入本仓库目录
2. 在工具中确认云开发环境 ID 与 `app.js` 中 `wx.cloud.init` 的 `env` 一致
3. 右键 `cloudfunctions/` 下各函数 → **上传并部署：云端安装依赖**
4. 在云开发控制台创建 `bills`、`follows`、`users`、`messages`、`categories` 集合，权限均设为「仅创建者可读写」
5. 编译运行，在模拟器或真机预览

> 小程序需完成备案后才能发布线上版本；开发 / 体验版可用于自测。备案相关填写见 [`docs/备案备注.md`](docs/备案备注.md)。

### 运行测试

纯函数逻辑（金额解析、日期范围、账单校验、消息校验、聊天时间格式化 / 按日归组 / 分页切片、未读角标文案）可在 Node 环境直接跑，无需小程序运行时：

```bash
# 推荐用法（禁用子进程隔离，规避 Windows 沙箱下 spawn EPERM）
node --test --test-isolation=none tests/*.test.js
```

## 设计文档

- [`docs/superpowers/specs/2026-08-11-bookkeeping-miniprogram-design.md`](docs/superpowers/specs/2026-08-11-bookkeeping-miniprogram-design.md) — 基础记账设计规格
- [`docs/superpowers/plans/2026-08-11-bookkeeping-miniprogram.md`](docs/superpowers/plans/2026-08-11-bookkeeping-miniprogram.md) — 基础记账实现计划
- [`docs/superpowers/specs/2026-08-12-follow-share-design.md`](docs/superpowers/specs/2026-08-12-follow-share-design.md) — 关注与分享设计规格
- [`docs/superpowers/plans/2026-08-12-follow-share.md`](docs/superpowers/plans/2026-08-12-follow-share.md) — 关注与分享实现计划
- [`docs/superpowers/specs/2026-08-12-follow-name-and-toggle-design.md`](docs/superpowers/specs/2026-08-12-follow-name-and-toggle-design.md) — 关注请求显示昵称 + 被关注开关设计规格
- [`docs/superpowers/plans/2026-08-12-follow-name-and-toggle.md`](docs/superpowers/plans/2026-08-12-follow-name-and-toggle.md) — 关注请求显示昵称 + 被关注开关实现计划
- [`docs/manual-test-follow.md`](docs/manual-test-follow.md) — 关注与分享手测脚本

## License

个人项目，仅供学习交流。
