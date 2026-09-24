# 数据埋点 + 关注分享卡片直达 设计规格

日期：2026-09-24　状态：已实施

## 背景与目标

薄荷账增长改造第三轮。两个目标：

1. **数据埋点**：补齐三个核心运营指标的数据基础，让后续运营决策有数可依。
2. **关注分享卡片直达**：把「邀请好友关注」的重链路（保存二维码→扫码→设昵称）升级为「转发分享卡片→好友点开→一键发起关注」。

## 一、数据埋点

### 方案选型

选 **`wx.reportAnalytics`**（微信自定义分析）：零后端成本、官方数据看板、无隐私风险。不自建埋点表（YAGNI，等自定义分析不够用再演进）。

> 前提：mp.weixin.qq.com 后台「统计 → 自定义分析」需创建同名事件才能在看板查看数据；API 本身未配置时静默成功，不报错。

### 事件定义

| 事件名 | 触发时机 | 属性 | 运营含义 |
|---|---|---|---|
| `first_bill_success` | 记账成功且本机首次（storage 标记） | 无 | 新用户激活率 |
| `share_click` | onShareAppMessage 被触发 / 海报分享菜单成功 | `page`: bills / stats / poster | 分享率与分享场景分布 |
| `reminder_subscribed` | 订阅授权弹窗用户点「允许」 | 无 | 打卡召回的授权漏斗 |

### 实现

- `utils/track.js`：`track(event, props)` → props 白名单清洗（仅 string/number/boolean，其余丢弃）→ `wx.reportAnalytics`。sender 可注入（`_setSender`）以便单元测试；所有异常吞掉，绝不影响业务。
- 「本机首次」用本地 storage 标记近似「首次记账」，重装设备会重计——可接受口径。

## 二、关注分享卡片直达

### 链路

```
A（我的页）点「邀请好友关注」→ 转发卡片（标题带 A 昵称，path=/pages/follow/follow?target=<openid>&nick=<enc>)
B 点开卡片 → 关注确认页（展示邀请人昵称 + 产品说明 + 昵称输入）
B 填昵称（可一键填微信建议昵称）→ 点「关注 TA」→ requestFollow(target)
→ pending，A 在「我的关注-待处理」同意后 B 可只读查看 A 账单
```

### 设计决策

- **保留现有审批模型**（request→approve），不改为直接通过：权限语义不变，云函数零改动。
- 昵称在关注页内联补填（`type="nickname"` 输入框 + login patch 保存），不再强制先跳「我的」页——去掉链路中最重的断点。
- 复用 `requestFollow` 的幂等与校验：自关注、对方关闭被关注、重复请求都有明确报错文案。
- 原「分享二维码 / 扫一扫」入口保留，两条链路并存。
- 分享卡片 path 中昵称 encodeURIComponent；`target` 非法（空/含斜杠）时关注页展示「链接无效」而非发起请求。

### 纯函数（TDD）

- `utils/qr.js` 新增：`buildFollowPath(openid, nick)`、`parseFollowShareQuery(options)`（返回 `{ target, nick }` 或 null）。
- `utils/track.js`：`sanitizeProps`、`track`（sender 注入测试）。

## 涉及文件

新增：`utils/track.js`、`pages/follow/follow.{js,wxml,wxss,json}`、`tests/track.test.js`
修改：`utils/qr.js`、`app.json`（注册 follow 页）、`pages/mine/mine.{js,wxml}`（邀请入口+onShareAppMessage）、`pages/bills/bills.js`、`pages/stats/stats.js`（埋点）、`tests/qr.test.js`

## 埋点数据如何使用（运营口径）

- 激活率 = first_bill_success 数 / 新增访问（后台「访问人数」）
- 分享率 = share_click 数 / 访问人数；各 page 属性对比海报 vs 常规分享的回流
- 授权漏斗 = reminder_subscribed / 记账成功次数（间接观察弹窗出现频次是否合适）
