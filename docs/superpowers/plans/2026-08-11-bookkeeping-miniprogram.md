# 记账小程序 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** 构建一个微信原生记账小程序，支持微信用户登录、按事件记支出、按日/月/年统计，薄荷绿主流视觉。

**Architecture:** 微信原生框架（WXML/WXSS/JS）+ 微信云开发（云数据库/云函数/云存储）。前端 3 个 Tab 页（账单/统计/我的）+ 中央悬浮"+"记账弹卡。聚合统计放云函数，前端只渲染。图表用 Canvas 自绘。

**Tech Stack:** 微信小程序原生框架、微信云开发、wx-server-sdk、Node 内置 `node:test`（纯逻辑单测，无外部框架）。

## Global Constraints

- 微信小程序需在「微信开发者工具」中打开运行；云函数需 AppID + 云开发环境才能真正调用。本地无云环境时，UI 静态部分仍可构建预览，涉及云调用的步骤需用户在 DevTools 内用真实环境验证。
- 金额一律以「分」存整数（Number），避免浮点误差；前端显示再除 100 格式化。
- 颜色 token（逐字照搬 spec）：主色 `#3eb575`、辅色 `#8fd3a8`/`#cfe9d9`、背景 `#f3f6f9`、卡片 `#fff`、正文 `#1a2b33`、次要文字 `#9aa5b1`、总览渐变 `linear-gradient(135deg,#3eb575,#2fa066)`。
- 圆角：卡片 14px、按钮 12px、弹卡顶部 18px、分类图标圆形。
- 卡片阴影：`0 2px 8px rgba(0,0,0,.06)`。
- 纯逻辑单测用 Node 内置 `node --test`，不安装 jest/miniprogram-simulate（spec YAGNI）。云函数 SDK 调用与 UI 用 DevTools 手动验证。
- 仅记「支出」，不含收入/转账/预算/导出。
- 用户身份：云开发 `openid` + `button open-type="chooseAvatar"` + `<input type="nickname">`，不用已废弃的 `wx.getUserProfile`。

## File Structure

```
D:\GIT\bookkeeping\
├── project.config.json          # 小程序项目配置
├── sitemap.json                 # 索引配置
├── app.js                       # 全局逻辑：启动时 login
├── app.json                     # 页面注册、TabBar、云开发 env
├── app.wxss                     # 全局样式、色板变量
├── constants/
│   └── categories.js             # 内置分类 seed
├── utils/
│   ├── format.js                # 金额 分↔元/格式化（纯函数，单测）
│   ├── date.js                  # 日期范围工具（纯函数，单测）
│   └── db.js                    # 云函数调用封装
├── pages/
│   ├── bills/  (wxml/wxss/js/json)
│   ├── stats/  (wxml/wxss/js/json)
│   └── mine/   (wxml/wxss/js/json)
├── components/
│   ├── bill-item/               # 账单行
│   ├── numpad/                  # 自定义数字键盘
│   ├── bill-card/               # 记账弹卡
│   └── chart/                   # Canvas 环形饼图 + 柱状
├── cloudfunctions/
│   ├── login/index.js + package.json
│   ├── saveBill/                # 含 validateBill 纯函数 + 单测
│   ├── deleteBill/
│   ├── getBills/
│   └── getStats/
└── tests/
    ├── format.test.js
    ├── date.test.js
    └── validateBill.test.js
```

---

### Task 1: 项目脚手架 + 常量 + 纯工具函数（TDD）

**Files:**
- Create: `project.config.json`, `sitemap.json`, `app.js`, `app.json`, `app.wxss`, `constants/categories.js`, `utils/format.js`, `utils/date.js`, `tests/format.test.js`, `tests/date.test.js`

**Interfaces:**
- Produces:
  - `utils/format.js` → `formatYuan(cents: number): string`、`parseToCents(yuanStr: string): number`、`formatMonthLabel(date: Date): string`
  - `utils/date.js` → `getMonthRange(date: Date): {start: Date, end: Date}`、`getYearRange(date: Date)`、`getDayRange(date: Date)`、`shiftMonth(date: Date, delta: number): Date`
  - `constants/categories.js` → `BUILTIN_CATEGORIES: Array<{key,name,icon,order,isBuiltin:true}>`

- [ ] **Step 1: 写 `tests/format.test.js`（失败测试）**

```js
const test = require('node:test');
const assert = require('node:assert');
const { formatYuan, parseToCents, formatMonthLabel } = require('../utils/format.js');

test('formatYuan 把分转成两位小数元', () => {
  assert.strictEqual(formatYuan(2850), '28.50');
  assert.strictEqual(formatYuan(0), '0.00');
  assert.strictEqual(formatYuan(5), '0.05');
});

test('parseToCents 把输入串转分，非法返回 0', () => {
  assert.strictEqual(parseToCents('28.5'), 2850);
  assert.strictEqual(parseToCents('28'), 2800);
  assert.strictEqual(parseToCents('28.55'), 2855);
  assert.strictEqual(parseToCents(''), 0);
  assert.strictEqual(parseToCents('abc'), 0);
  assert.strictEqual(parseToCents('28.555'), 0); // 超过2位小数
});

test('formatMonthLabel 输出 "2026年8月"', () => {
  assert.strictEqual(formatMonthLabel(new Date('2026-08-11')), '2026年8月');
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `node --test tests/format.test.js`
Expected: FAIL，`Cannot find module '../utils/format.js'`

- [ ] **Step 3: 写 `utils/format.js` 实现**

```js
// 金额工具：以「分」为内部整数单位
function formatYuan(cents) {
  return (Math.round(cents) / 100).toFixed(2);
}

function parseToCents(yuanStr) {
  if (typeof yuanStr !== 'string') return 0;
  const s = yuanStr.trim();
  if (s === '') return 0;
  // 允许可选整数部分 + 最多2位小数
  if (!/^\d+(\.\d{1,2})?$/.test(s)) return 0;
  const [intPart, decPart = ''] = s.split('.');
  const cents = parseInt(intPart, 10) * 100 + (decPart ? parseInt(decPart.padEnd(2, '0'), 10) : 0);
  return cents;
}

function formatMonthLabel(date) {
  return `${date.getFullYear()}年${date.getMonth() + 1}月`;
}

module.exports = { formatYuan, parseToCents, formatMonthLabel };
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `node --test tests/format.test.js`
Expected: PASS（3 个 test 全过）

- [ ] **Step 5: 写 `tests/date.test.js`（失败测试）**

```js
const test = require('node:test');
const assert = require('node:assert');
const { getMonthRange, getYearRange, getDayRange, shiftMonth } = require('../utils/date.js');

test('getMonthRange 返回月起 00:00:00 到月末 23:59:59.999', () => {
  const { start, end } = getMonthRange(new Date('2026-08-15T10:00:00'));
  assert.strictEqual(start.getMonth(), 7); // 8月=索引7
  assert.strictEqual(start.getDate(), 1);
  assert.strictEqual(end.getMonth(), 7);
  assert.strictEqual(end.getDate(), 31);
});

test('getYearRange 返回全年范围', () => {
  const { start, end } = getYearRange(new Date('2026-06-15'));
  assert.strictEqual(start.getMonth(), 0);
  assert.strictEqual(start.getDate(), 1);
  assert.strictEqual(end.getMonth(), 11);
  assert.strictEqual(end.getDate(), 31);
});

test('getDayRange 返回当日全天范围', () => {
  const { start, end } = getDayRange(new Date('2026-08-11T15:30:00'));
  assert.strictEqual(start.getHours(), 0);
  assert.strictEqual(end.getHours(), 23);
});

test('shiftMonth 月份增减', () => {
  const d = new Date('2026-08-15');
  assert.strictEqual(shiftMonth(d, -1).getMonth(), 6); // 上月7月
  assert.strictEqual(shiftMonth(d, 1).getMonth(), 8);  // 下月9月
  assert.strictEqual(shiftMonth(d, -8).getFullYear(), 2025); // 跨年
});
```

- [ ] **Step 6: 运行测试，确认失败**

Run: `node --test tests/date.test.js`
Expected: FAIL，`Cannot find module '../utils/date.js'`

- [ ] **Step 7: 写 `utils/date.js` 实现**

```js
function startOfDay(date) {
  const d = new Date(date);
  d.setHours(0, 0, 0, 0);
  return d;
}
function endOfDay(date) {
  const d = new Date(date);
  d.setHours(23, 59, 59, 999);
  return d;
}
function getDayRange(date) {
  return { start: startOfDay(date), end: endOfDay(date) };
}
function getMonthRange(date) {
  const start = new Date(date.getFullYear(), date.getMonth(), 1, 0, 0, 0, 0);
  const end = new Date(date.getFullYear(), date.getMonth() + 1, 0, 23, 59, 59, 999);
  return { start, end };
}
function getYearRange(date) {
  const start = new Date(date.getFullYear(), 0, 1, 0, 0, 0, 0);
  const end = new Date(date.getFullYear(), 11, 31, 23, 59, 59, 999);
  return { start, end };
}
function shiftMonth(date, delta) {
  return new Date(date.getFullYear(), date.getMonth() + delta, 1, 0, 0, 0, 0);
}
module.exports = { getDayRange, getMonthRange, getYearRange, shiftMonth, startOfDay, endOfDay };
```

- [ ] **Step 8: 运行测试，确认通过**

Run: `node --test tests/date.test.js`
Expected: PASS

- [ ] **Step 9: 写 `constants/categories.js`**

```js
// 内置支出分类 seed（与云数据库 categories 集合一致）
const BUILTIN_CATEGORIES = [
  { key: 'food',     name: '餐饮', icon: '🍜', order: 1, isBuiltin: true },
  { key: 'transport',name: '交通', icon: '🚌', order: 2, isBuiltin: true },
  { key: 'shop',     name: '购物', icon: '🛒', order: 3, isBuiltin: true },
  { key: 'house',    name: '住房', icon: '🏠', order: 4, isBuiltin: true },
  { key: 'fun',      name: '娱乐', icon: '🎮', order: 5, isBuiltin: true },
  { key: 'medical',  name: '医疗', icon: '💊', order: 6, isBuiltin: true },
  { key: 'study',    name: '学习', icon: '📚', order: 7, isBuiltin: true },
  { key: 'other',    name: '其他', icon: '📝', order: 8, isBuiltin: true },
];
module.exports = { BUILTIN_CATEGORIES };
```

- [ ] **Step 10: 写 `project.config.json`（占位 AppID，用户替换）**

```json
{
  "miniprogramRoot": "./",
  "cloudfunctionRoot": "cloudfunctions/",
  "setting": { "urlCheck": true, "es6": true, "postcss": true, "minified": true },
  "appid": "REPLACE_WITH_YOUR_APPID",
  "projectname": "bookkeeping",
  "libVersion": "latest"
}
```

- [ ] **Step 11: 写 `sitemap.json`**

```json
{ "desc": "关于本文件的更多信息，请参考文档 https://developers.weixin.qq.com/miniprogram/dev/reference/configuration/sitemap.html", "rules": [{ "action": "allow", "page": "*" }] }
```

- [ ] **Step 12: 写 `app.json`（注册页面 + TabBar + 云开发）**

```json
{
  "pages": ["pages/bills/bills", "pages/stats/stats", "pages/mine/mine"],
  "window": {
    "navigationBarBackgroundColor": "#3eb575",
    "navigationBarTitleText": "记账",
    "navigationBarTextStyle": "white",
    "backgroundColor": "#f3f6f9"
  },
  "tabBar": {
    "color": "#9aa5b1",
    "selectedColor": "#3eb575",
    "backgroundColor": "#ffffff",
    "borderStyle": "white",
    "list": [
      { "pagePath": "pages/bills/bills", "text": "账单" },
      { "pagePath": "pages/stats/stats", "text": "统计" },
      { "pagePath": "pages/mine/mine", "text": "我的" }
    ]
  },
  "sitemapLocation": "sitemap.json",
  "cloud": true,
  "style": "v1"
}
```

> 注：中央凸起"+"FAB 不在 tabBar 配置中，而是作为各页内绝对定位的悬浮组件实现（见 Task 10）。TabBar 仅 3 个 Tab。

- [ ] **Step 13: 写 `app.wxss`（全局色板 + 基础类）**

```css
page {
  background: #f3f6f9;
  color: #1a2b33;
  font-family: -apple-system, "PingFang SC", "Helvetica Neue", sans-serif;
  font-size: 14px;
}
.page-bg { background: #f3f6f9; min-height: 100vh; }
.card { background: #fff; border-radius: 14px; box-shadow: 0 2px 8px rgba(0,0,0,.06); }
.muted { color: #9aa5b1; font-size: 12px; }
.btn-primary { background: #3eb575; color: #fff; border-radius: 12px; text-align: center; font-weight: 600; }
```

- [ ] **Step 14: 写 `app.js`（先空壳，login 在 Task 14 接入）**

```js
App({
  globalData: { userInfo: null, cloudInited: false },
  onLaunch() {
    if (!wx.cloud) {
      console.error('请使用 2.2.3 或以上的基础库以使用云能力');
      return;
    }
    wx.cloud.init({ env: 'REPLACE_WITH_YOUR_ENV_ID', traceUser: true });
    this.globalData.cloudInited = true;
  }
});
```

- [ ] **Step 15: 建空页面占位（让项目能编译预览）**

为 `pages/bills/`、`pages/stats/`、`pages/mine/` 各创建 `.wxml`/`.wxss`/`.js`/`.json` 四件套占位。以 `pages/bills/bills.js` 为例：

```js
Page({ data: {}, onLoad() {} });
```
`bills.json`: `{ "usingComponents": [] }`；`bills.wxml`: `<view class="page-bg">账单页</view>`；`bills.wxss`: 空。stats、mine 同理（文案分别为"统计页""我的页"）。

- [ ] **Step 16: Commit**

```bash
git add project.config.json sitemap.json app.js app.json app.wxss constants/ utils/ tests/ pages/
git commit -m "feat: 项目脚手架 + 内置分类 + 金额/日期工具(带单测)"
```

---

### Task 2: 云函数 login

**Files:**
- Create: `cloudfunctions/login/index.js`, `cloudfunctions/login/package.json`

**Interfaces:**
- Consumes: `constants/categories.js` 的 `BUILTIN_CATEGORIES`
- Produces: 云函数 `login` 返回 `{ openid, user: {nickName, avatarUrl} | null }`；首次调用会为用户创建空 user 文档并 seed 内置分类（如尚无）。

- [ ] **Step 1: 写 `cloudfunctions/login/package.json`**

```json
{
  "name": "login",
  "version": "1.0.0",
  "main": "index.js",
  "dependencies": { "wx-server-sdk": "~2.6.3" }
}
```

- [ ] **Step 2: 写 `cloudfunctions/login/index.js`**

```js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const BUILTIN_CATEGORIES = require('../../constants/categories.js').BUILTIN_CATEGORIES;

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext();
  // upsert user
  const userQ = await db.collection('users').where({ _openid: OPENID }).get();
  let user = userQ.data[0] || null;
  if (!user) {
    const addRes = await db.collection('users').add({ data: { _openid: OPENID, nickName: '', avatarUrl: '' } });
    user = { _id: addRes._id, _openid: OPENID, nickName: '', avatarUrl: '' };
  }
  // seed 内置分类（仅当用户无任何分类时）
  const catQ = await db.collection('categories').where({ _openid: OPENID }).count();
  if (catQ.total === 0) {
    const rows = BUILTIN_CATEGORIES.map(c => ({ ...c, _openid: OPENID }));
    await db.collection('categories').add({ data: rows[0] });
    // 云数据库 add 一次一条；批量循环
    for (const r of rows.slice(1)) {
      await db.collection('categories').add({ data: r });
    }
  }
  return { openid: OPENID, user };
};
```

> 注：`require('../../constants/categories.js')` 在云函数部署时需确保该文件随云函数上传。云函数根目录默认只上传函数目录内文件；为此 Task 1 的 `constants/categories.js` 需复制一份到 `cloudfunctions/login/` 下，或改在云函数内联定义。**采用内联方式更稳**——把 BUILTIN 数组直接写进 `login/index.js`，删除跨目录 require。下面 Step 3 修正。

- [ ] **Step 3: 修正为内联（避免跨目录依赖）**

替换 `cloudfunctions/login/index.js` 顶部 `require` 行为内联常量：

```js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const BUILTIN_CATEGORIES = [
  { key: 'food', name: '餐饮', icon: '🍜', order: 1, isBuiltin: true },
  { key: 'transport', name: '交通', icon: '🚌', order: 2, isBuiltin: true },
  { key: 'shop', name: '购物', icon: '🛒', order: 3, isBuiltin: true },
  { key: 'house', name: '住房', icon: '🏠', order: 4, isBuiltin: true },
  { key: 'fun', name: '娱乐', icon: '🎮', order: 5, isBuiltin: true },
  { key: 'medical', name: '医疗', icon: '💊', order: 6, isBuiltin: true },
  { key: 'study', name: '学习', icon: '📚', order: 7, isBuiltin: true },
  { key: 'other', name: '其他', icon: '📝', order: 8, isBuiltin: true },
];

exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext();
  const userQ = await db.collection('users').where({ _openid: OPENID }).get();
  let user = userQ.data[0] || null;
  if (!user) {
    const addRes = await db.collection('users').add({ data: { _openid: OPENID, nickName: '', avatarUrl: '' } });
    user = { _id: addRes._id, _openid: OPENID, nickName: '', avatarUrl: '' };
  }
  const catCount = await db.collection('categories').where({ _openid: OPENID }).count();
  if (catCount.total === 0) {
    for (const c of BUILTIN_CATEGORIES) {
      await db.collection('categories').add({ data: { ...c, _openid: OPENID } });
    }
  }
  return { openid: OPENID, user };
};
```

- [ ] **Step 4: 在 DevTools 云开发控制台手动冒烟（需真实云环境）**

打开微信开发者工具 → 云开发控制台 → 云函数 → 上传部署 `login` → 在「云测试」输入 `{}` 调用。
Expected: 返回 `{ openid: "o...", user: { _openid, nickName: "", avatarUrl: "" } }`；云数据库 `users`、`categories` 各新增一条记录。

> 无云环境时跳过本步，记录「待云端验证」，继续后续 Task。

- [ ] **Step 5: Commit**

```bash
git add cloudfunctions/login/
git commit -m "feat: login 云函数(用户 upsert + 内置分类 seed)"
```

---

### Task 3: 云函数 saveBill + deleteBill（含 validateBill TDD）

**Files:**
- Create: `cloudfunctions/saveBill/index.js`, `cloudfunctions/saveBill/package.json`, `cloudfunctions/saveBill/validateBill.js`, `tests/validateBill.test.js`, `cloudfunctions/deleteBill/index.js`, `cloudfunctions/deleteBill/package.json`

**Interfaces:**
- Consumes: bills 集合结构（amount 分、category、note、date）
- Produces:
  - `saveBill` 接受 `{ _id?, amount, category, note, date }`，返回 `{ _id }`；新增/编辑二合一
  - `deleteBill` 接受 `{ _id }`，返回 `{ removed: 1 }`
  - 纯函数 `validateBill(input): { ok: boolean, data?: object, error?: string }`（单测覆盖）

- [ ] **Step 1: 写 `tests/validateBill.test.js`（失败测试）**

```js
const test = require('node:test');
const assert = require('node:assert');
const { validateBill } = require('../cloudfunctions/saveBill/validateBill.js');

test('合法账单通过', () => {
  const r = validateBill({ amount: 2850, category: 'food', note: '午餐', date: '2026-08-11' });
  assert.strictEqual(r.ok, true);
  assert.strictEqual(r.data.amount, 2850);
  assert.ok(r.data.date instanceof Date);
});

test('金额非正数拒绝', () => {
  assert.strictEqual(validateBill({ amount: 0, category: 'food', date: '2026-08-11' }).ok, false);
  assert.strictEqual(validateBill({ amount: -5, category: 'food', date: '2026-08-11' }).ok, false);
});

test('金额超上限(100万=1亿元分)拒绝', () => {
  assert.strictEqual(validateBill({ amount: 10000000000, category: 'food', date: '2026-08-11' }).ok, false);
});

test('缺分类拒绝', () => {
  assert.strictEqual(validateBill({ amount: 100, date: '2026-08-11' }).ok, false);
});

test('缺日期拒绝', () => {
  assert.strictEqual(validateBill({ amount: 100, category: 'food' }).ok, false);
});
```

- [ ] **Step 2: 运行测试，确认失败**

Run: `node --test tests/validateBill.test.js`
Expected: FAIL，找不到 `validateBill.js`

- [ ] **Step 3: 写 `cloudfunctions/saveBill/validateBill.js` 实现**

```js
const MAX_CENTS = 1000000000; // 单笔上限 1000万元(分)
function validateBill(input) {
  if (!input || typeof input !== 'object') return { ok: false, error: '参数为空' };
  const { amount, category, note, date } = input;
  if (typeof amount !== 'number' || !Number.isFinite(amount) || !Number.isInteger(amount)) {
    return { ok: false, error: '金额必须是整数分' };
  }
  if (amount <= 0) return { ok: false, error: '金额必须大于0' };
  if (amount > MAX_CENTS) return { ok: false, error: '金额超出上限' };
  if (!category || typeof category !== 'string') return { ok: false, error: '缺少分类' };
  const d = date ? new Date(date) : null;
  if (!d || isNaN(d.getTime())) return { ok: false, error: '日期无效' };
  return { ok: true, data: { amount, category: category.trim(), note: (note || '').toString().trim(), date: d } };
}
module.exports = { validateBill };
```

- [ ] **Step 4: 运行测试，确认通过**

Run: `node --test tests/validateBill.test.js`
Expected: PASS（5 个全过）

- [ ] **Step 5: 写 `cloudfunctions/saveBill/package.json`**

```json
{ "name": "saveBill", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 6: 写 `cloudfunctions/saveBill/index.js`**

```js
const cloud = require('wx-server-sdk');
const { validateBill } = require('./validateBill.js');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const v = validateBill(event);
  if (!v.ok) return { ok: false, error: v.error };
  const { amount, category, note, date } = v.data;
  let _id = event._id;
  if (_id) {
    await db.collection('bills').doc(_id).update({ data: { amount, category, note, date } });
  } else {
    const res = await db.collection('bills').add({
      data: { _openid: OPENID, amount, category, note, date, createTime: db.serverDate() }
    });
    _id = res._id;
  }
  return { ok: true, _id };
};
```

- [ ] **Step 7: 写 `cloudfunctions/deleteBill/package.json`**

```json
{ "name": "deleteBill", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 8: 写 `cloudfunctions/deleteBill/index.js`**

```js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { _id } = event;
  if (!_id) return { ok: false, error: '缺少 _id' };
  // 校验归属：只能删自己的账单
  const q = await db.collection('bills').where({ _id, _openid: OPENID }).get();
  if (!q.data.length) return { ok: false, error: '账单不存在或无权操作' };
  await db.collection('bills').doc(_id).remove();
  return { ok: true, removed: 1 };
};
```

- [ ] **Step 9: Commit**

```bash
git add cloudfunctions/saveBill/ cloudfunctions/deleteBill/ tests/validateBill.test.js
git commit -m "feat: saveBill(含校验纯函数+单测) 与 deleteBill 云函数"
```

---

### Task 4: 云函数 getBills

**Files:**
- Create: `cloudfunctions/getBills/index.js`, `cloudfunctions/getBills/package.json`

**Interfaces:**
- Consumes: bills 集合（按 date 范围）
- Produces: `getBills({ start, end })` 返回 `{ ok: true, bills: Array<bill> }`，按 date 倒序。`start`/`end` 为 ISO 串。

- [ ] **Step 1: 写 `cloudfunctions/getBills/package.json`**

```json
{ "name": "getBills", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 2: 写 `cloudfunctions/getBills/index.js`**

```js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { start, end } = event;
  if (!start || !end) return { ok: false, error: '缺少时间范围' };
  const res = await db.collection('bills')
    .where({ _openid: OPENID, date: _.gte(new Date(start)).and(_.lte(new Date(end))) })
    .orderBy('date', 'desc')
    .limit(500)
    .get();
  return { ok: true, bills: res.data };
};
```

- [ ] **Step 3: 手动冒烟（待云端）**

DevTools 云函数控制台 → 上传 `getBills` → 先用 `saveBill` 造一条，再调用 `{ "start": "2026-08-01T00:00:00", "end": "2026-08-31T23:59:59" }`。
Expected: `bills` 数组含刚造的记录。

- [ ] **Step 4: Commit**

```bash
git add cloudfunctions/getBills/
git commit -m "feat: getBills 云函数(按日期范围拉账单)"
```

---

### Task 5: 云函数 getStats（聚合）

**Files:**
- Create: `cloudfunctions/getStats/index.js`, `cloudfunctions/getStats/package.json`

**Interfaces:**
- Consumes: bills 集合 + `getMonthRange/getYearRange/getDayRange` 的语义
- Produces: `getStats({ range: 'day'|'month'|'year', date })` 返回 `{ ok, total, count, byCategory: [{category, amount}], trend: [{label, amount}] }`。
  - day 视图 trend 为当天各笔明细 `[{label: 备注/分类, amount}]`
  - month 视图 trend 为 `[{label:'1'..'31', amount}]`
  - year 视图 trend 为 `[{label:'1月'..'12月', amount}]`

- [ ] **Step 1: 写 `cloudfunctions/getStats/package.json`**

```json
{ "name": "getStats", "version": "1.0.0", "main": "index.js", "dependencies": { "wx-server-sdk": "~2.6.3" } }
```

- [ ] **Step 2: 写 `cloudfunctions/getStats/index.js`**

```js
const cloud = require('wx-server-sdk');
cloud.init({ env: cloud.DYNAMIC_CURRENT_ENV });
const db = cloud.database();
const _ = db.command;
const $ = db.command.aggregate;

function rangeFor(range, date) {
  const d = new Date(date);
  if (range === 'day') {
    const start = new Date(d); start.setHours(0,0,0,0);
    const end = new Date(d); end.setHours(23,59,59,999);
    return { start, end };
  }
  if (range === 'month') {
    const start = new Date(d.getFullYear(), d.getMonth(), 1, 0,0,0,0);
    const end = new Date(d.getFullYear(), d.getMonth()+1, 0, 23,59,59,999);
    return { start, end };
  }
  // year
  const start = new Date(d.getFullYear(), 0, 1, 0,0,0,0);
  const end = new Date(d.getFullYear(), 11, 31, 23,59,59,999);
  return { start, end };
}

exports.main = async (event) => {
  const { OPENID } = cloud.getWXContext();
  const { range = 'month', date } = event;
  if (!date) return { ok: false, error: '缺少 date' };
  const { start, end } = rangeFor(range, new Date(date));

  // 1) 拉范围内全部账单（个人数据量小，500 上限足够）
  const res = await db.collection('bills')
    .where({ _openid: OPENID, date: _.gte(start).and(_.lte(end)) })
    .orderBy('date', 'asc')
    .limit(500)
    .get();
  const bills = res.data;

  // 2) 总额 + 分类汇总
  let total = 0;
  const catMap = {};
  for (const b of bills) {
    total += b.amount;
    catMap[b.category] = (catMap[b.category] || 0) + b.amount;
  }
  const byCategory = Object.entries(catMap).map(([category, amount]) => ({ category, amount })).sort((a,b)=>b.amount-a.amount);

  // 3) 趋势
  let trend;
  if (range === 'day') {
    trend = bills.map(b => ({ label: b.note || b.category, amount: b.amount }));
  } else if (range === 'month') {
    const days = new Date(start.getFullYear(), start.getMonth()+1, 0).getDate();
    const arr = Array.from({length: days}, (_, i) => ({ label: String(i+1), amount: 0 }));
    for (const b of bills) {
      const day = new Date(b.date).getDate();
      arr[day-1].amount += b.amount;
    }
    trend = arr;
  } else {
    const arr = Array.from({length: 12}, (_, i) => ({ label: (i+1)+'月', amount: 0 }));
    for (const b of bills) {
      const m = new Date(b.date).getMonth();
      arr[m].amount += b.amount;
    }
    trend = arr;
  }

  return { ok: true, total, count: bills.length, byCategory, trend };
};
```

> 说明：用前端式聚合而非 `$aggregate` pipeline，是因为个人数据量小、代码可读性更高且可在本地对拍验证；spec 要求「聚合放云函数避免前端拉全量」，此处仍满足（前端只拿结果集，不拉 bills）。

- [ ] **Step 3: 手动冒烟（待云端）**

先用 saveBill 造若干条不同日期账单 → 上传 getStats → 调用 `{ "range":"month", "date":"2026-08-15" }`，校验 total/byCategory/trend。

- [ ] **Step 4: Commit**

```bash
git add cloudfunctions/getStats/
git commit -m "feat: getStats 云函数(日/月/年聚合)"
```

---

### Task 6: 前端云调用封装 utils/db.js

**Files:**
- Create: `utils/db.js`

**Interfaces:**
- Produces: `callCloud(name, data): Promise<any>`（统一错误处理）、`getBillsRange(start,end)`、`getStats(range,date)`、`saveBill(payload)`、`deleteBill(_id)`

- [ ] **Step 1: 写 `utils/db.js`**

```js
function callCloud(name, data = {}) {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({ name, data,
      success: res => resolve(res.result),
      fail: err => { console.error('云函数失败', name, err); reject(err); }
    });
  });
}

const getBillsRange = (start, end) => callCloud('getBills', { start: start.toISOString(), end: end.toISOString() });
const getStats = (range, date) => callCloud('getStats', { range, date: new Date(date).toISOString() });
const saveBill = (payload) => callCloud('saveBill', payload);
const deleteBill = (_id) => callCloud('deleteBill', { _id });

module.exports = { callCloud, getBillsRange, getStats, saveBill, deleteBill };
```

- [ ] **Step 2: Commit**

```bash
git add utils/db.js
git commit -m "feat: 前端云调用封装 utils/db.js"
```

---

### Task 7: bill-item 组件

**Files:**
- Create: `components/bill-item/bill-item.wxml`, `.wxss`, `.js`, `.json`

**Interfaces:**
- Consumes: 一条 bill `{ _id, amount, category, note, date }` + 分类元数据 map（key→{name,icon}）
- Produces: 事件 `longpress`（携带 bill）、`tap`

- [ ] **Step 1: 写 `components/bill-item/bill-item.json`**

```json
{ "component": true, "usingComponents": [] }
```

- [ ] **Step 2: 写 `components/bill-item/bill-item.js`**

```js
const { formatYuan } = require('../../utils/format.js');
Component({
  properties: {
    bill: { type: Object, value: {} },
    catMeta: { type: Object, value: {} } // { food:{name:'餐饮',icon:'🍜'}, ... }
  },
  data: { displayAmount: '' },
  observers: {
    'bill': function (bill) {
      this.setData({ displayAmount: '¥ ' + formatYuan(bill.amount || 0) });
    }
  },
  methods: {
    onTap() { this.triggerEvent('tap', { bill: this.data.bill }); },
    onLong() { this.triggerEvent('longpress', { bill: this.data.bill }); }
  }
});
```

- [ ] **Step 3: 写 `components/bill-item/bill-item.wxml`**

```xml
<view class="row" bindtap="onTap" bindlongpress="onLong">
  <view class="icon">{{catMeta[bill.category].icon || '📝'}}</view>
  <view class="mid">
    <view class="title">{{bill.note || catMeta[bill.category].name}}</view>
    <view class="sub">{{catMeta[bill.category].name}}</view>
  </view>
  <view class="amt">{{displayAmount}}</view>
</view>
```

- [ ] **Step 4: 写 `components/bill-item/bill-item.wxss`**

```css
.row { display: flex; align-items: center; padding: 12px; border-bottom: 1px solid #f5f7f9; }
.icon { width: 36px; height: 36px; border-radius: 50%; background: #f3f6f9; display: flex; align-items: center; justify-content: center; font-size: 18px; margin-right: 10px; flex-shrink: 0; }
.mid { flex: 1; }
.title { font-size: 14px; color: #1a2b33; }
.sub { font-size: 11px; color: #9aa5b1; }
.amt { font-size: 15px; font-weight: 600; color: #1a2b33; }
```

- [ ] **Step 5: Commit**

```bash
git add components/bill-item/
git commit -m "feat: bill-item 账单行组件"
```

---

### Task 8: numpad 组件（自定义数字键盘）

**Files:**
- Create: `components/numpad/numpad.wxml`, `.wxss`, `.js`, `.json`

**Interfaces:**
- Produces: 事件 `press`（携带 `{ key: '0'-'9'|'.'|'back'|'plus'|'again'|'done' }`）

- [ ] **Step 1: 写 `components/numpad/numpad.json`**

```json
{ "component": true, "usingComponents": [] }
```

- [ ] **Step 2: 写 `components/numpad/numpad.js`**

```js
Component({
  data: {
    keys: [
      { k: '7', t: '7' }, { k: '8', t: '8' }, { k: '9', t: '9' }, { k: 'back', t: '⌫' },
      { k: '4', t: '4' }, { k: '5', t: '5' }, { k: '6', t: '6' }, { k: 'plus', t: '+' },
      { k: '1', t: '1' }, { k: '2', t: '2' }, { k: '3', t: '3' }, { k: 'again', t: '再记' },
      { k: '0', t: '0' }, { k: 'dot', t: '.' }, { k: 'done', t: '完成' }
    ]
  },
  methods: {
    onTap(e) {
      const k = e.currentTarget.dataset.k;
      // 完成键占两格，用整行特殊处理：done 单独样式
      this.triggerEvent('press', { key: k });
    }
  }
});
```

> 注：为让"完成"键跨两列显眼，WXML 中 done 用单独 class；grid 4 列布局下 keys 的最后两格为 `0` 与 `.`，"完成"作为第 4 列最后一行的宽按钮。为简化，采用 4 列等宽、"再记/完成"各占一格的布局（与草图一致）。

- [ ] **Step 3: 写 `components/numpad/numpad.wxml`**

```xml
<view class="pad">
  <block wx:for="{{keys}}" wx:key="k">
    <view class="key {{item.k==='done' ? 'key-done' : ''}} {{item.k==='again'||item.k==='plus'||item.k==='back' ? 'key-fn' : ''}}"
      data-k="{{item.k}}" bindtap="onTap">{{item.t}}</view>
  </block>
</view>
```

- [ ] **Step 4: 写 `components/numpad/numpad.wxss`**

```css
.pad { display: grid; grid-template-columns: repeat(4, 1fr); gap: 1px; background: #eef0f4; }
.key { background: #fff; padding: 16px 0; text-align: center; font-size: 18px; color: #1a2b33; }
.key:active { background: #f3f6f9; }
.key-fn { background: #f3f6f9; color: #9aa5b1; }
.key-done { background: #3eb575; color: #fff; font-weight: 600; }
```

- [ ] **Step 5: Commit**

```bash
git add components/numpad/
git commit -m "feat: numpad 自定义数字键盘组件"
```

---

### Task 9: bill-card 记账弹卡组件

**Files:**
- Create: `components/bill-card/bill-card.wxml`, `.wxss`, `.js`, `.json`

**Interfaces:**
- Consumes: `categories: Array<{key,name,icon}>`、`defaultDate: Date`
- Produces: 事件 `save`（携带 `{ _id?, amount: cents, category, note, date, again: boolean }`）、`close`

- [ ] **Step 1: 写 `components/bill-card/bill-card.json`**

```json
{ "component": true, "usingComponents": { "numpad": "../numpad/numpad" } }
```

- [ ] **Step 2: 写 `components/bill-card/bill-card.js`**

```js
const { parseToCents, formatYuan } = require('../../utils/format.js');
Component({
  properties: {
    visible: { type: Boolean, value: false },
    categories: { type: Array, value: [] },
    editBill: { type: Object, value: null } // 非空=编辑模式
  },
  data: {
    amountStr: '',      // 显示用输入串，如 '28.5'
    category: '',       // 选中分类 key
    note: '',
    date: '',           // yyyy-mm-dd
    catName: ''
  },
  observers: {
    'editBill': function (b) {
      if (b && b._id) {
        this.setData({
          amountStr: formatYuan(b.amount),
          category: b.category, note: b.note || '',
          date: this.toInput(new Date(b.date)),
          catName: (this.data.categories.find(c=>c.key===b.category)||{}).name || ''
        });
      }
    },
    'categories': function (cats) {
      if (!this.data.category && cats.length) {
        this.setData({ category: cats[0].key, catName: cats[0].name });
      }
    }
  },
  methods: {
    toInput(d) {
      const p = n => String(n).padStart(2,'0');
      return `${d.getFullYear()}-${p(d.getMonth()+1)}-${p(d.getDate())}`;
    },
    pickCat(e) {
      const { key, name } = e.currentTarget.dataset;
      this.setData({ category: key, catName: name });
    },
    onNote(e) { this.setData({ note: e.detail.value }); },
    onDate(e) { this.setData({ date: e.detail.value }); },
    onKey(e) {
      const { key } = e.detail;
      let s = this.data.amountStr;
      if (key === 'back') s = s.slice(0, -1);
      else if (key === 'dot') { if (!s.includes('.')) s += '.'; }
      else if (key === 'plus') { /* 连加：暂存+清空，由 done/again 提交 */ }
      else if (key === 'again') { this.commit(true); }
      else if (key === 'done') { this.commit(false); }
      else { s = (s + key); }
      // 防两个小数点/前导0
      s = s.replace(/^0(\d)/, '$1');
      this.setData({ amountStr: s });
    },
    commit(again) {
      const cents = parseToCents(this.data.amountStr);
      if (cents <= 0) {
        wx.showToast({ title: '请输入金额', icon: 'none' });
        return;
      }
      if (!this.data.category) { wx.showToast({ title: '请选分类', icon: 'none' }); return; }
      const payload = {
        amount: cents,
        category: this.data.category,
        note: this.data.note,
        date: this.data.date ? new Date(this.data.date + 'T00:00:00') : new Date(),
        again
      };
      if (this.data.editBill && this.data.editBill._id) payload._id = this.data.editBill._id;
      this.triggerEvent('save', payload);
      // 再记：清空金额与备注，保留分类
      if (again) {
        this.setData({ amountStr: '', note: '' });
      } else {
        this.setData({ amountStr: '', note: '', date: this.toInput(new Date()) });
      }
    },
    onClose() { this.triggerEvent('close'); },
    noop() {} // 遮罩点击不关闭(防误触)，由关闭按钮关
  }
});
```

- [ ] **Step 3: 写 `components/bill-card/bill-card.wxml`**

```xml
<view class="mask {{visible ? 'show' : ''}}" catchtap="noop">
  <view class="sheet">
    <view class="handle" bindtap="onClose"></view>
    <view class="amt-label">支出{{catName ? ' · ' + catName : ''}}</view>
    <view class="amt"><text class="cur">¥</text> {{amountStr || '0.00'}}</view>

    <scroll-view scroll-x class="cats">
      <view wx:for="{{categories}}" wx:key="key"
        class="cat {{item.key===category ? 'on' : ''}}"
        data-key="{{item.key}}" data-name="{{item.name}}" bindtap="pickCat">
        <view class="cat-icon">{{item.icon}}</view>
        <view class="cat-name">{{item.name}}</view>
      </view>
    </scroll-view>

    <view class="meta">
      <input class="note" placeholder="📝 备注" value="{{note}}" bindinput="onNote" />
      <picker mode="date" value="{{date}}" bindchange="onDate">
        <view class="date">📅 {{date || '今天'}}</view>
      </picker>
    </view>

    <numpad bind:press="onKey"></numpad>
  </view>
</view>
```

- [ ] **Step 4: 写 `components/bill-card/bill-card.wxss`**

```css
.mask { position: fixed; inset: 0; background: rgba(0,0,0,.35); display: flex; align-items: flex-end; opacity: 0; pointer-events: none; transition: opacity .2s; z-index: 100; }
.mask.show { opacity: 1; pointer-events: auto; }
.sheet { width: 100%; background: #fff; border-radius: 18px 18px 0 0; padding: 14px 14px 0; transform: translateY(100%); transition: transform .25s; }
.mask.show .sheet { transform: translateY(0); }
.handle { width: 36px; height: 4px; background: #e0e6eb; border-radius: 2px; margin: 0 auto 12px; }
.amt-label { text-align: center; font-size: 12px; color: #9aa5b1; }
.amt { text-align: center; font-size: 36px; font-weight: 700; color: #1a2b33; margin: 4px 0 12px; }
.amt .cur { color: #3eb575; }
.cats { white-space: nowrap; margin-bottom: 10px; }
.cat { display: inline-flex; flex-direction: column; align-items: center; gap: 4px; margin-right: 12px; }
.cat-icon { width: 40px; height: 40px; border-radius: 50%; background: #f3f6f9; display: flex; align-items: center; justify-content: center; font-size: 18px; }
.cat.on .cat-icon { background: #e8f7ef; border: 2px solid #3eb575; box-sizing: border-box; }
.cat-name { font-size: 11px; color: #9aa5b1; }
.cat.on .cat-name { color: #3eb575; }
.meta { display: flex; gap: 8px; margin-bottom: 10px; }
.note { flex: 1; background: #f3f6f9; border-radius: 10px; padding: 9px; font-size: 12px; }
.date { background: #f3f6f9; border-radius: 10px; padding: 9px; font-size: 12px; color: #1a2b33; }
```

- [ ] **Step 5: Commit**

```bash
git add components/bill-card/
git commit -m "feat: bill-card 记账弹卡(自定义键盘+分类+备注+日期)"
```

---

### Task 10: bills 账单页（落地页 + FAB + 列表）

**Files:**
- Modify/Create: `pages/bills/bills.{wxml,wxss,js,json}`

**Interfaces:**
- Consumes: `db.getBillsRange`、`db.saveBill`、`db.deleteBill`、`utils/date.getMonthRange/shiftMonth`、`utils/format`、bill-item、bill-card
- Produces: 落地页，月份切换、列表分组、本月概览、FAB 触发弹卡

- [ ] **Step 1: 写 `pages/bills/bills.json`**

```json
{ "usingComponents": { "bill-item": "/components/bill-item/bill-item", "bill-card": "/components/bill-card/bill-card" } }
```

- [ ] **Step 2: 写 `pages/bills/bills.js`**

```js
const { getBillsRange, saveBill, deleteBill } = require('../../utils/db.js');
const { getMonthRange, shiftMonth } = require('../../utils/date.js');
const { formatYuan, formatMonthLabel } = require('../../utils/format.js');
const { BUILTIN_CATEGORIES } = require('../../constants/categories.js');

const catMeta = {};
BUILTIN_CATEGORIES.forEach(c => { catMeta[c.key] = { name: c.name, icon: c.icon }; });

Page({
  data: {
    cursor: new Date(),     // 当前查看的月份
    monthLabel: '',
    monthTotal: 0,
    monthCount: 0,
    groups: [],             // [{dateLabel, dayTotal, items:[bill]}]
    cardVisible: false,
    editBill: null,
    categories: BUILTIN_CATEGORIES,
    catMeta
  },
  onLoad() { this.refresh(); },
  onShow() { this.refresh(); }, // 从其他页返回刷新
  async refresh() {
    const { start, end } = getMonthRange(this.data.cursor);
    let res;
    try { res = await getBillsRange(start, end); }
    catch (e) { wx.showToast({ title: '加载失败', icon: 'none' }); return; }
    if (!res.ok) { wx.showToast({ title: res.error || '加载失败', icon: 'none' }); return; }
    const bills = res.bills || [];
    // 分组
    const map = {};
    bills.forEach(b => {
      const d = new Date(b.date);
      const key = `${d.getMonth()+1}月${d.getDate()}日`;
      if (!map[key]) map[key] = { dateLabel: key, dayTotal: 0, items: [] };
      map[key].dayTotal += b.amount;
      map[key].items.push(b);
    });
    const groups = Object.values(map);
    const monthTotal = bills.reduce((s,b)=>s+b.amount,0);
    this.setData({
      monthLabel: formatMonthLabel(this.data.cursor),
      monthTotal, monthCount: bills.length, groups,
      cardVisible: false
    });
  },
  prevMonth() { this.setData({ cursor: shiftMonth(this.data.cursor, -1) }, this.refresh); },
  nextMonth() { this.setData({ cursor: shiftMonth(this.data.cursor, 1) }, this.refresh); },
  openCard() { this.setData({ editBill: null, cardVisible: true }); },
  closeCard() { this.setData({ cardVisible: false }); },
  async onSave(e) {
    const p = e.detail;
    try {
      const r = await saveBill(p);
      if (!r.ok) { wx.showToast({ title: r.error || '保存失败', icon: 'none' }); return; }
      if (p.again) { wx.showToast({ title: '已记一笔', icon: 'none' }); this.refresh(); }
      else { this.setData({ cardVisible: false }); this.refresh(); }
    } catch (err) { wx.showToast({ title: '保存失败', icon: 'none' }); }
  },
  onItemLong(e) {
    const bill = e.detail.bill;
    wx.showActionSheet({ itemList: ['编辑', '删除'], success: r => {
      if (r.tapIndex === 0) { this.setData({ editBill: bill, cardVisible: true }); }
      else if (r.tapIndex === 1) { this.confirmDelete(bill); }
    }});
  },
  confirmDelete(bill) {
    wx.showModal({ title: '删除', content: '删除这笔账单？', success: async m => {
      if (!m.confirm) return;
      try { const r = await deleteBill(bill._id); if (r.ok) this.refresh(); else wx.showToast({title:'删除失败',icon:'none'}); }
      catch(e){ wx.showToast({title:'删除失败',icon:'none'}); }
    }});
  }
});
```

- [ ] **Step 3: 写 `pages/bills/bills.wxml`**

```xml
<view class="page-bg">
  <view class="hero">
    <view class="hero-sub">{{monthLabel}} · 支出</view>
    <view class="hero-amt">¥ {{monthTotal >= 0 ? heroDisplay : ''}}</view>
    <view class="hero-foot">共 {{monthCount}} 笔</view>
  </view>

  <view class="month-bar">
    <view class="m-btn" bindtap="prevMonth">‹ {{monthLabel}}</view>
    <view class="m-mid">本月</view>
    <view class="m-btn muted" bindtap="nextMonth">下月 ›</view>
  </view>

  <view class="list">
    <block wx:for="{{groups}}" wx:key="dateLabel">
      <view class="grp-head">
        <text>{{item.dateLabel}}</text>
        <text>¥ {{item.dayTotal}}</text>
      </view>
      <view class="card grp">
        <bill-item wx:for="{{item.items}}" wx:for-item="b" wx:key="_id"
          bill="{{b}}" catMeta="{{catMeta}}" bind:longpress="onItemLong"></bill-item>
      </view>
    </block>
  </view>

  <view class="fab" bindtap="openCard">＋</view>
  <bill-card visible="{{cardVisible}}" categories="{{categories}}"
    editBill="{{editBill}}" bind:save="onSave" bind:close="closeCard"></bill-card>
</view>
```

> 注：`heroDisplay` —— wxml 直接用金额需为字符串。改为在 js 中预格式化 `monthTotalLabel` 并在 wxml 显示。下面 Step 4 修正为 setData `monthTotalLabel`。

- [ ] **Step 4: 修正 hero 显示金额用格式化字符串**

在 `bills.js` 的 `refresh()` 中 `monthTotal` 计算后追加：

```js
    this.setData({
      monthLabel: formatMonthLabel(this.data.cursor),
      monthTotal, monthCount: bills.length, groups,
      monthTotalLabel: formatYuan(monthTotal),
      cardVisible: false
    });
```
并把 wxml 的 hero-amt 改为 `<view class="hero-amt">¥ {{monthTotalLabel}}</view>`，grp-head 改为 `¥ {{item.dayTotalLabel}}`。同时在分组时为每组设 `dayTotalLabel: formatYuan(dayTotal)`。

分组循环改为：
```js
      map[key].dayTotal += b.amount;
      map[key].dayTotalLabel = formatYuan(map[key].dayTotal);
      map[key].items.push(b);
```

- [ ] **Step 5: 写 `pages/bills/bills.wxss`**

```css
.hero { background: linear-gradient(135deg,#3eb575,#2fa066); padding: 18px 16px 22px; color: #fff; }
.hero-sub { font-size: 12px; opacity: .85; }
.hero-amt { font-size: 30px; font-weight: 700; margin: 4px 0 2px; }
.hero-foot { font-size: 12px; opacity: .85; }
.month-bar { display: flex; justify-content: space-between; align-items: center; padding: 12px 16px; background: #fff; border-bottom: 1px solid #f0f3f6; }
.m-btn { font-size: 14px; font-weight: 600; color: #1a2b33; }
.m-btn.muted { color: #cfd6dd; }
.m-mid { font-size: 12px; color: #9aa5b1; }
.list { padding: 8px 16px 80px; }
.grp-head { display: flex; justify-content: space-between; font-size: 12px; color: #9aa5b1; padding: 8px 4px; }
.grp { overflow: hidden; margin-bottom: 10px; }
.grp bill-item:last-child .row { border-bottom: none; }
.fab { position: fixed; right: 20px; bottom: 90px; width: 56px; height: 56px; border-radius: 50%; background: #3eb575; color: #fff; font-size: 30px; display: flex; align-items: center; justify-content: center; box-shadow: 0 4px 12px rgba(62,181,117,.45); z-index: 50; }
```

- [ ] **Step 6: 手动验证（DevTools 预览，需云环境）**

编译预览 → 账单页显示 hero/月份条/空列表/FAB → 点 FAB 弹出弹卡 → 输金额选分类点"完成" → 列表出现该笔 → 长按选删除/编辑。
Expected: 记账→列表→编辑/删除闭环正常，金额显示两位小数。

- [ ] **Step 7: Commit**

```bash
git add pages/bills/
git commit -m "feat: bills 账单页(hero+月份切换+分组列表+FAB+弹卡接入)"
```

---

### Task 11: chart 组件（Canvas 环形饼图 + 柱状）

**Files:**
- Create: `components/chart/chart.wxml`, `.wxss`, `.js`, `.json`

**Interfaces:**
- Consumes: properties `type: 'ring'|'bar'`、`data: Array<{label,amount}>`（bar）或 `byCategory + total`（ring）
- Produces: 仅渲染，无事件

- [ ] **Step 1: 写 `components/chart/chart.json`**

```json
{ "component": true, "usingComponents": [] }
```

- [ ] **Step 2: 写 `components/chart/chart.js`**

```js
const { formatYuan } = require('../../utils/format.js');
const RING_COLORS = ['#3eb575', '#8fd3a8', '#cfe9d9', '#a8d5c0', '#e8f7ef', '#bfe3cf', '#d9efe2', '#eef2f5'];

Component({
  properties: {
    type: { type: String, value: 'ring' },           // ring | bar
    ringData: { type: Array, value: [] },             // [{category, amount, meta:{name,icon}}]
    barData: { type: Array, value: [] },              // [{label, amount}]
    total: { type: Number, value: 0 }
  },
  data: { canvasId: '' },
  lifetimes: {
    attached() {
      this.setData({ canvasId: 'c' + Math.floor(Math.random()*1e9) }, () => this.draw());
    }
  },
  observers: {
    'ringData, barData, total': function () { this.draw(); }
  },
  methods: {
    draw() {
      const id = this.data.canvasId;
      if (!id) return;
      const query = this.createSelectorQuery();
      query.select('#' + id).fields({ node: true, size: true }).exec(res => {
        if (!res[0]) return;
        const canvas = res[0].node;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const dpr = wx.getSystemInfoSync().pixelRatio;
        canvas.width = res[0].width * dpr;
        canvas.height = res[0].height * dpr;
        ctx.scale(dpr, dpr);
        const w = res[0].width, h = res[0].height;
        if (this.data.type === 'ring') this.drawRing(ctx, w, h);
        else this.drawBar(ctx, w, h);
      });
    },
    drawRing(ctx, w, h) {
      const cx = h/2 + 10, cy = h/2, r = h/2 - 6;
      let start = -Math.PI/2;
      const total = this.data.total || 0;
      if (total <= 0) return;
      this.data.ringData.forEach((seg, i) => {
        const ang = (seg.amount / total) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, start, start + ang);
        ctx.lineWidth = 14; ctx.strokeStyle = RING_COLORS[i % RING_COLORS.length];
        ctx.stroke();
        start += ang;
      });
      // 中心文字
      ctx.fillStyle = '#9aa5b1'; ctx.font = '10px sans-serif'; ctx.textAlign = 'center';
      ctx.fillText('支出', cx, cy - 6);
      ctx.fillStyle = '#1a2b33'; ctx.font = 'bold 12px sans-serif';
      ctx.fillText('¥' + formatYuan(total), cx, cy + 10);
    },
    drawBar(ctx, w, h) {
      const data = this.data.barData || [];
      if (!data.length) return;
      const max = Math.max(...data.map(d => d.amount), 1);
      const bw = w / data.length;
      const barW = bw * 0.5;
      ctx.fillStyle = '#cfe9d9';
      data.forEach((d, i) => {
        const bh = (d.amount / max) * (h - 20);
        const x = i * bw + (bw - barW)/2;
        const y = h - 12 - bh;
        ctx.fillStyle = (d.amount === max && max>0) ? '#3eb575' : '#cfe9d9';
        ctx.fillRect(x, y, barW, Math.max(bh, 2));
      });
    }
  }
});
```

- [ ] **Step 3: 写 `components/chart/chart.wxml`**

```xml
<canvas type="2d" id="{{canvasId}}" class="cv"></canvas>
```

- [ ] **Step 4: 写 `components/chart/chart.wxss`**

```css
.cv { width: 100%; height: 110px; }
```

- [ ] **Step 5: Commit**

```bash
git add components/chart/
git commit -m "feat: chart Canvas 组件(环形饼图+柱状图)"
```

---

### Task 12: stats 统计页

**Files:**
- Modify/Create: `pages/stats/stats.{wxml,wxss,js,json}`

**Interfaces:**
- Consumes: `db.getStats`、`chart` 组件、`utils/format`
- Produces: 日/月/年切换、日期切换、总额卡、分类饼图、趋势柱状

- [ ] **Step 1: 写 `pages/stats/stats.json`**

```json
{ "usingComponents": { "chart": "/components/chart/chart" } }
```

- [ ] **Step 2: 写 `pages/stats/stats.js`**

```js
const { getStats } = require('../../utils/db.js');
const { formatYuan } = require('../../utils/format.js');
const { BUILTIN_CATEGORIES } = require('../../constants/categories.js');
const catMeta = {}; BUILTIN_CATEGORIES.forEach(c => catMeta[c.key] = c);

const RING_COLORS = ['#3eb575','#8fd3a8','#cfe9d9','#a8d5c0','#e8f7ef','#bfe3cf','#d9efe2','#eef2f5'];

Page({
  data: {
    range: 'month',         // day|month|year
    cursor: new Date(),
    dateLabel: '',
    totalLabel: '0.00',
    count: 0,
    ringData: [],           // [{category, amount, meta}]
    legend: [],             // [{name, color, amount, percent}]
    trendMode: 'bar',       // day=detail, month/year=bar
    barData: [],
    detailList: []          // day 视图明细
  },
  onLoad() { this.refresh(); },
  switchRange(e) { this.setData({ range: e.currentTarget.dataset.r }, this.refresh); },
  prev() { this.shift(-1); },
  next() { this.shift(1); },
  shift(d) {
    const c = new Date(this.data.cursor);
    if (this.data.range === 'day') c.setDate(c.getDate() + d);
    else if (this.data.range === 'month') c.setMonth(c.getMonth() + d);
    else c.setFullYear(c.getFullYear() + d);
    this.setData({ cursor: c }, this.refresh);
  },
  async refresh() {
    this.setData({ dateLabel: this.labelFor() });
    let res;
    try { res = await getStats(this.data.range, this.data.cursor); }
    catch(e){ wx.showToast({title:'加载失败',icon:'none'}); return; }
    if (!res.ok) { wx.showToast({title: res.error||'加载失败',icon:'none'}); return; }
    const total = res.total || 0;
    const ringData = (res.byCategory||[]).map((c,i)=>({ category:c.category, amount:c.amount, meta: catMeta[c.category] || {name:c.category, icon:'📝'} }));
    const legend = ringData.map((r,i)=>({ name: r.meta.name, color: RING_COLORS[i%RING_COLORS.length], amountLabel: formatYuan(r.amount), percent: total ? Math.round(r.amount/total*100) : 0 }));
    if (this.data.range === 'day') {
      this.setData({ totalLabel: formatYuan(total), count: res.count, ringData, legend, trendMode:'detail', detailList: (res.trend||[]).map(t=>({label:t.label, amountLabel:formatYuan(t.amount)})), barData: [] });
    } else {
      this.setData({ totalLabel: formatYuan(total), count: res.count, ringData, legend, trendMode:'bar', barData: res.trend||[], detailList: [] });
    }
  },
  labelFor() {
    const d = this.data.cursor;
    if (this.data.range === 'day') { const p=n=>String(n).padStart(2,'0'); return `${d.getFullYear()}/${p(d.getMonth()+1)}/${p(d.getDate())}`; }
    if (this.data.range === 'month') return `${d.getFullYear()}年${d.getMonth()+1}月`;
    return `${d.getFullYear()}年`;
  }
});
```

- [ ] **Step 3: 写 `pages/stats/stats.wxml`**

```xml
<view class="page-bg">
  <view class="seg">
    <view class="seg-item {{range==='day'?'on':''}}" data-r="day" bindtap="switchRange">日</view>
    <view class="seg-item {{range==='month'?'on':''}}" data-r="month" bindtap="switchRange">月</view>
    <view class="seg-item {{range==='year'?'on':''}}" data-r="year" bindtap="switchRange">年</view>
  </view>

  <view class="nav">
    <view class="nav-btn" bindtap="prev">‹</view>
    <view class="nav-label">{{dateLabel}}</view>
    <view class="nav-btn" bindtap="next">›</view>
  </view>

  <view class="card total-card">
    <view class="muted">当期支出</view>
    <view class="total">¥ {{totalLabel}}</view>
    <view class="muted">共 {{count}} 笔</view>
  </view>

  <view class="card sec">
    <view class="sec-title">支出分类</view>
    <chart type="ring" ringData="{{ringData}}" total="{{count}}" wx:if="{{ringData.length}}"></chart>
    <view class="legend">
      <view class="lg-row" wx:for="{{legend}}" wx:key="name">
        <text class="lg-dot" style="background:{{item.color}}"></text>
        <text class="lg-name">{{item.name}}</text>
        <text class="lg-val">¥{{item.amountLabel}} {{item.percent}}%</text>
      </view>
    </view>
  </view>

  <view class="card sec">
    <view class="sec-title">{{range==='day' ? '当日明细' : (range==='month' ? '每日趋势' : '每月趋势')}}</view>
    <chart type="bar" barData="{{barData}}" wx:if="{{trendMode==='bar'}}"></chart>
    <view class="detail" wx:if="{{trendMode==='detail'}}">
      <view class="dt-row" wx:for="{{detailList}}" wx:key="label">
        <text>{{item.label}}</text><text>¥{{item.amountLabel}}</text>
      </view>
      <view class="muted empty" wx:if="{{detailList.length===0}}">当天暂无记录</view>
    </view>
  </view>
</view>
```

> 修正：ring 的 `total` 应传金额分（`monthTotal`），而非 `count`。Step 4 修正。

- [ ] **Step 4: 修正 ring total 传金额**

stats.js refresh 中保留 `total` 变量到 data，wxml ring 用 `total="{{totalCents}}"`。在 setData 中加 `totalCents: total`：

```js
    this.setData({ dateLabel: this.labelFor(), totalCents: total });
```
wxml 改为 `<chart type="ring" ringData="{{ringData}}" total="{{totalCents}}" wx:if="{{ringData.length}}"></chart>`。

- [ ] **Step 5: 写 `pages/stats/stats.wxss`**

```css
.seg { display: flex; background: #fff; border-radius: 12px; padding: 4px; margin: 12px 16px; }
.seg-item { flex: 1; text-align: center; padding: 8px; border-radius: 8px; color: #9aa5b1; font-size: 13px; }
.seg-item.on { background: #3eb575; color: #fff; font-weight: 600; }
.nav { display: flex; justify-content: space-between; align-items: center; padding: 0 24px 12px; }
.nav-btn { font-size: 18px; color: #9aa5b1; }
.nav-label { font-size: 15px; font-weight: 600; }
.card { margin: 0 16px 12px; padding: 14px; }
.total-card { background: #fff; }
.total { font-size: 28px; font-weight: 700; color: #1a2b33; margin: 4px 0; }
.sec-title { font-size: 14px; font-weight: 600; margin-bottom: 10px; }
.legend { margin-top: 10px; }
.lg-row { display: flex; align-items: center; padding: 3px 0; font-size: 12px; }
.lg-dot { width: 8px; height: 8px; border-radius: 2px; margin-right: 6px; }
.lg-name { flex: 1; }
.lg-val { color: #9aa5b1; }
.detail .dt-row { display: flex; justify-content: space-between; padding: 6px 0; font-size: 13px; border-bottom: 1px solid #f5f7f9; }
.empty { text-align: center; padding: 12px 0; }
```

- [ ] **Step 6: 手动验证**

切换日/月/年 → 日期左右切换 → 饼图与图例一致 → 月/年有柱状趋势、日视图为明细列表。
Expected: 各 range 数据与总额一致，柱图最高项为薄荷绿。

- [ ] **Step 7: Commit**

```bash
git add pages/stats/
git commit -m "feat: stats 统计页(日/月/年+饼图+柱状趋势)"
```

---

### Task 13: mine 我的页（用户信息 + 分类管理）

**Files:**
- Modify/Create: `pages/mine/mine.{wxml,wxss,js,json}`

**Interfaces:**
- Consumes: `app.globalData.userInfo`、`db.callCloud`（拉分类）、云存储上传头像
- Produces: 我的页：头像+昵称获取、分类列表、设置入口

- [ ] **Step 1: 写 `pages/mine/mine.json`**

```json
{ "usingComponents": [] }
```

- [ ] **Step 2: 写 `pages/mine/mine.js`**

```js
const { callCloud } = require('../../utils/db.js');
const app = getApp();
Page({
  data: { user: { nickName: '', avatarUrl: '' }, categories: [] },
  onShow() { this.loadUser(); this.loadCats(); },
  async loadUser() {
    if (app.globalData.userInfo) { this.setData({ user: app.globalData.userInfo }); return; }
    try { const r = await callCloud('login'); if (r && r.user) { app.globalData.userInfo = r.user; this.setData({ user: r.user }); } }
    catch(e){}
  },
  async loadCats() {
    try { const r = await callCloud('getBills', {}); /* 占位 */ } catch(e){}
    // 分类从 login 后已 seed；这里用云数据库直读
    const db = wx.cloud.database();
    db.collection('categories').orderBy('order','asc').get().then(res => {
      this.setData({ categories: res.data });
    }).catch(()=>{});
  },
  onChooseAvatar(e) {
    const path = e.detail.avatarUrl;
    wx.cloud.uploadFile({ cloudPath: 'avatars/' + Date.now() + '.png', filePath: path,
      success: up => {
        const avatarUrl = up.fileID;
        this.updateUser({ avatarUrl });
      }, fail: () => wx.showToast({ title: '头像上传失败', icon: 'none' }) });
  },
  onNickname(e) { this.updateUser({ nickName: e.detail.value }); },
  async updateUser(patch) {
    const db = wx.cloud.database();
    try {
      // 用云函数更新更稳（带 openid）；此处简化直接 update
      await callCloud('login', patch); // login 接受 patch 更新（见下方 Task 14 扩展）
      const u = { ...this.data.user, ...patch };
      app.globalData.userInfo = u; this.setData({ user: u });
    } catch(e){ wx.showToast({ title: '保存失败', icon: 'none' }); }
  }
});
```

> 注：`login` 暂未支持 patch 更新。Task 14 Step 2 会扩展 login 接受可选 `patch` 字段更新用户。若未扩展，mine 页头像/昵称更新会失败——必须先做 Task 14 Step 2。

- [ ] **Step 3: 写 `pages/mine/mine.wxml`**

```xml
<view class="page-bg">
  <view class="card profile">
    <button class="avatar-btn" open-type="chooseAvatar" bind:chooseavatar="onChooseAvatar">
      <image class="avatar" src="{{user.avatarUrl || '/static/avatar.png'}}" mode="aspectFill"></image>
    </button>
    <input class="nick" type="nickname" placeholder="点击设置昵称" value="{{user.nickName}}" bindblur="onNickname"></input>
  </view>

  <view class="card sec">
    <view class="sec-title">分类管理</view>
    <view class="cat-row" wx:for="{{categories}}" wx:key="_id">
      <text class="cat-ico">{{item.icon}}</text>
      <text class="cat-nm">{{item.name}}</text>
      <text class="cat-tag" wx:if="{{item.isBuiltin}}">内置</text>
    </view>
    <view class="muted" wx:if="{{categories.length===0}}">暂无分类</view>
  </view>

  <view class="card sec">
    <view class="set-row" bindtap="clearCache">清除缓存</view>
    <view class="set-row">关于</view>
  </view>
</view>
```

- [ ] **Step 4: 写 `pages/mine/mine.wxss`**

```css
.profile { display: flex; flex-direction: column; align-items: center; gap: 10px; padding: 20px; margin: 12px 16px; }
.avatar-btn { padding: 0; background: transparent; line-height: normal; }
.avatar-btn::after { border: none; }
.avatar { width: 64px; height: 64px; border-radius: 50%; background: #eef2f5; }
.nick { text-align: center; font-size: 15px; border-bottom: 1px solid #f0f3f6; padding: 4px 8px; }
.sec { margin: 0 16px 12px; padding: 14px; }
.sec-title { font-size: 14px; font-weight: 600; margin-bottom: 8px; }
.cat-row { display: flex; align-items: center; padding: 8px 0; border-bottom: 1px solid #f5f7f9; }
.cat-ico { margin-right: 10px; font-size: 18px; }
.cat-nm { flex: 1; font-size: 14px; }
.cat-tag { font-size: 10px; color: #9aa5b1; border: 1px solid #e0e6eb; border-radius: 4px; padding: 0 4px; }
.set-row { padding: 12px 0; border-bottom: 1px solid #f5f7f9; font-size: 14px; }
.set-row:last-child { border-bottom: none; }
```

- [ ] **Step 5: 加 `mine.js` 的 clearCache 方法**

```js
  clearCache() { wx.clearStorage({ success: () => wx.showToast({ title: '已清除', icon: 'success' }) }); }
```

- [ ] **Step 6: 准备默认头像占位图**

在项目根 `static/` 放一张 `avatar.png`（任意 64x64 占位图；若无，可改为不显示图、用 emoji）。最简：在 mine.wxml 的 image src 兜底改为：
```xml
<image class="avatar" src="{{user.avatarUrl || '/static/avatar.png'}}" mode="aspectFill" binderror="onAvatarErr"></image>
```
并在 mine.js 加 `onAvatarErr(){ this.setData({ 'user.avatarUrl': '' }) }`，并把默认 src 用一个 base64 内联兜底。若无图资源，跳过本步，DevTools 会报资源缺失但不阻断功能。

- [ ] **Step 7: Commit**

```bash
git add pages/mine/
git commit -m "feat: mine 我的页(头像昵称获取+分类管理+设置)"
```

---

### Task 14: app.js login 接入 + login 云函数扩展 patch + 端到端验证

**Files:**
- Modify: `cloudfunctions/login/index.js`（支持 patch 更新）、`app.js`（启动 login）

**Interfaces:**
- 闭合：app 启动调用 login 拿 user 存 globalData；mine 页 patch 更新回写。

- [ ] **Step 1: 扩展 `cloudfunctions/login/index.js` 支持 patch**

在 `exports.main` 内 `return` 前插入 patch 处理：

```js
exports.main = async (event, context) => {
  const { OPENID } = cloud.getWXContext();
  const userQ = await db.collection('users').where({ _openid: OPENID }).get();
  let user = userQ.data[0] || null;
  if (!user) {
    const addRes = await db.collection('users').add({ data: { _openid: OPENID, nickName: '', avatarUrl: '' } });
    user = { _id: addRes._id, _openid: OPENID, nickName: '', avatarUrl: '' };
  }
  // 分类 seed（保持原逻辑）...
  const catCount = await db.collection('categories').where({ _openid: OPENID }).count();
  if (catCount.total === 0) {
    for (const c of BUILTIN_CATEGORIES) { await db.collection('categories').add({ data: { ...c, _openid: OPENID } }); }
  }
  // patch 更新（来自 mine 页）
  if (event && event.patch && typeof event.patch === 'object') {
    const patch = {};
    if (typeof event.patch.nickName === 'string') patch.nickName = event.patch.nickName;
    if (typeof event.patch.avatarUrl === 'string') patch.avatarUrl = event.patch.avatarUrl;
    if (Object.keys(patch).length) {
      await db.collection('users').doc(user._id).update({ data: patch });
      user = { ...user, ...patch };
    }
  }
  return { openid: OPENID, user };
};
```

> mine.js 的 `updateUser` 当前传的是扁平字段（如 `{nickName}`）而非 `{patch:{...}}`。需同步修正 mine.js `updateUser`：
```js
    const r = await callCloud('login', { patch: patch });
```

- [ ] **Step 2: 改 `app.js` 启动 login**

```js
App({
  globalData: { userInfo: null, cloudInited: false },
  onLaunch() {
    if (!wx.cloud) { console.error('请使用 2.2.3+ 基础库'); return; }
    wx.cloud.init({ env: 'REPLACE_WITH_YOUR_ENV_ID', traceUser: true });
    this.globalData.cloudInited = true;
    // 登录拿用户
    wx.cloud.callFunction({ name: 'login', success: res => {
      if (res.result && res.result.user) this.globalData.userInfo = res.result.user;
    }, fail: () => console.warn('login 失败') });
  }
});
```

- [ ] **Step 3: 重新上传所有云函数**

在 DevTools 右键 `cloudfunctions/` 下每个函数 → 上传并部署。

- [ ] **Step 4: 端到端手动验证清单**

逐项在 DevTools 真机预览中执行并打勾：
1. 启动小程序无报错，云数据库 users 生成当前 openid 记录、categories 生成 8 条内置。
2. 账单页 hero 显示本月支出 ¥0.00。
3. 点 FAB → 弹卡输入 28.5 → 选餐饮 → 点"完成" → 列表出现"1笔 ¥28.50"。
4. 点"再记" → 连续记 3 笔 → 弹卡保持打开、列表刷新。
5. 长按某笔 → 编辑改金额 → 列表更新。
6. 长按 → 删除 → 列表移除。
7. 统计页月视图 → 饼图与图例金额一致、柱状图最高项薄荷绿。
8. 统计页切年视图 → 柱状按月。
9. 统计页切日视图 → 当日明细列表。
10. 我的页 → 点头像选图 → 昵称输入 → 返回再进数据保留。
11. 关闭 Wifi 模拟断网 → 操作时 Toast 提示加载失败、不崩。
12. 月份切换边界：从 1 月点上一月 → 跨年到 12 月，hero 文案正确。

- [ ] **Step 5: Commit**

```bash
git add app.js cloudfunctions/login/index.js pages/mine/mine.js
git commit -m "feat: app 启动 login 接入 + login 支持 patch + 端到端验证"
```

---

## Self-Review 已完成

- **Spec 覆盖**：登录（T2/T14）、记账弹卡事项+金额+日期（T9/T10）、日/月/年统计（T5/T12）、主流薄荷绿设计（贯穿样式）、获取微信用户（T2/T13/T14）。✅ 全覆盖。
- **占位符扫描**：无 TBD/TODO；"REPLACE_WITH_YOUR_APPID/ENV_ID" 是用户必填占位，已在 Task 1/14 标注替换。
- **类型一致**：`saveBill` 返回 `{ok, _id}` 与 bills 页 `r.ok` 一致；`getStats` 返回字段 `byCategory/trend/total/count` 与 stats 页消费一致；`parseToCents/formatYuan` 在多处使用签名一致。
- 修正项：Task 10 hero 金额改为格式化字符串；Task 12 ring total 改为 `totalCents`；Task 13/14 mine 的 patch 字段统一为 `{patch:{...}}`。
