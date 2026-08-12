# 关注与分享 手测脚本

## 前置

- 两个微信账号 A、B，均体验版登录。
- 所有 7 个新云函数（`shareQr`/`requestFollow`/`listFollows`/`approveFollow`/`rejectFollow`/`setAlias`/`unfollow`）+ 改造后的 `getBills`/`getStats` 已在云开发部署（云端安装依赖）。
- 云数据库建 `bills`、`follows` 集合，权限均「仅创建者可读写」。

## 流程

1. A：我的 → 分享我的二维码 → 见二维码图片 → 点「保存到相册」→ 相册出现图片。
2. B：我的 → 扫一扫，关注别人 → 扫 A 二维码 → toast「已请求，待对方同意」。
3. A：我的 → 我的关注（入口有红点 1）→ 关注请求区列出 B → 点「同意」→ toast「已同意」。
4. B：我的 → 我的关注 → 「我的关注」列表出现 A（昵称=A 的 nickName）。
5. B 点 A 条目 → 跳账单页 → 标题「薄荷账（A）」→ 无右下角 + 按钮、左滑失效、长按失效。
6. B 切到统计页 → 显示 A 的统计 → 标题「薄荷账（A）」。
7. B 点账单页「‹ 切回我」→ 标题「薄荷账（我）」→ 恢复可写、+ 按钮回来。
8. B 长按 A 条目 → 输入「张三」→ 列表显示「张三」→ 点进去标题「薄荷账（张三）」。
9. B 点 A 条目右侧「取消」→ 确认 → 列表移除 A → 再切不到 A。
10. A：我的 → 我的关注 → 切到「薄荷账（我）」条目同样可返回本人账单。

## 越权 / 异常

- 未同意直接在云函数测试带 `targetOpenid` 调 `getBills` → `{ ok:false, error:'未关注或未通过' }`。
- `approveFollow` 用非 target 的 `_id`（即别人账上的请求）→ `{ ok:false, error:'无权操作' }`。
- 扫到非 `bohe:follow:` 前缀的二维码 → toast「不是薄荷账二维码」。
- 自扫自己二维码 → `requestFollow` 返回 `{ ok:false, error:'不能关注自己' }`。

## 纯逻辑单测

```bash
node --test tests/qr.test.js tests/request-logic.test.js
```

预期：qr 3/3、request-logic 6/6 通过。
