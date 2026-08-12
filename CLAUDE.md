# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Project

薄荷账 — a WeChat mini program for daily **expense** tracking (no income/budget). Built on WeChat Cloud Development (云函数 + 云数据库), no self-hosted backend. Data is isolated per user by `openid`.

## Commands

```bash
# Run pure-logic unit tests (Node, no mini program runtime needed)
node --test tests/*.test.js

# Run a single test file
node --test tests/qr.test.js

# Syntax-check a JS file (wx.* globals are unresolved but syntax is checked)
node -c path/to/file.js
```

There is no build/lint step. The mini program is opened directly in **微信开发者工具** (WeChat DevTools) — import the repo root, set the cloud env, deploy cloud functions by right-clicking each folder under `cloudfunctions/` → "上传并部署：云端安装依赖". Cloud functions install their own npm deps server-side (see each `package.json`).

## Cloud env & deploy constraints

- Cloud env id lives in `app.js` (`wx.cloud.init({ env: 'cloud1-d0gjazb78df0e2076' })`). AppID in `project.config.json`.
- **Cloud functions cannot `require` across folders** — each function folder is uploaded as its own bundle. Shared pure logic must be co-located in the function's own folder (pattern: `cloudfunctions/saveBill/validateBill.js`) and tested via relative require from `tests/`. Do not create a shared `cloudfunctions/_shared/` — it won't bundle.
- Client (`utils/`) and server (`cloudfunctions/`) can't share modules either — duplicate trivial constants (e.g. the `bohe:follow:` QR payload prefix is inlined in `shareQr` and defined in `utils/qr.js`).

## Architecture

**Data flow**: pages → `utils/db.js` (promisified `wx.cloud.callFunction` wrappers) → cloud functions → cloud DB. Client never talks to DB directly except `pages/mine/mine.js loadCats()` reads the `categories` collection directly (per-user copy, owner-readable).

**Amounts are integer cents everywhere** (e.g. `2850` = ¥28.50). See `utils/format.js` (`formatYuan`/`parseToCents`). Never store floats.

**Cursor pattern**: pages keep the current view date as a **millisecond timestamp** in `data.cursor` (not a `Date`) — `Date` objects lose type through `setData` serialization. Reconstruct with `new Date(cursor)` at use site.

**Viewer / follow feature** (the cross-cutting concern): `app.globalData.viewer` is `null` (viewing self) or `{ openid, nickName }` (viewing a followed user). `pages/bills` and `pages/stats` read it on `onShow`, set the nav title to `薄荷账（昵称）`/`薄荷账（我）` (in `applyViewer`, called from both `onLoad` and `onShow`), pass `viewer.openid` as `targetOpenid` to `getBills`/`getStats`, and switch to read-only (hide the 记一笔 FAB, `bill-item readOnly`). `viewer` is set from `pages/mine` (tap a followed entry) or reset via the 切回我 button. Cloud-side, `getBills`/`getStats` verify an `accepted` `follows` doc before returning another user's data.

**Allow-being-followed toggle**: `users.allowFollow` (absent = `true`). The 「允许被人关注」 switch on `pages/mine` calls `setAllowFollow`, which sets the field and, when turning **off**, cancels every follow where I'm the target: `pending` → `rejected`, `accepted` → `cancelled` (a new status; `getBills`/`getStats` already require `accepted`, so `cancelled` blocks access automatically). `requestFollow` reads the target's `allowFollow` and rejects without inserting when `false`.

**Nickname (薄荷账昵称)**: `users.nickName` is set only via the mine page `<input type="nickname">` (one-tap WeChat suggestion). Cloud functions can't resolve openid→WeChat name. `requestFollow` snapshots the requester's nickName as `followerNickName`; `approveFollow` snapshots the target's as `targetNickName`. Both the share (`openShare`) and scan (`openScan`) entries gate on a set nickName with a `wx.showToast` + early `return` — **no `await` before `wx.scanCode`**, or the user-gesture context is lost and the camera won't open. The nickname input uses `bindinput` to `setData` the bound value live (so the WeChat suggestion isn't reverted by the controlled value) and saves on `bindblur`.

## Cloud functions

Each is self-contained. The convention: a co-located pure-logic module (`*.js`) holds decisions worth unit-testing; `index.js` does the cloud SDK glue and calls the module. All authorization uses `cloud.getWXContext().OPENID` — never trust a client-supplied openid; always compare against the doc's `followerOpenid`/`targetOpenid` before mutating.

## Cloud DB collections

- `bills` — `{ _openid, amount(cents), category(key), note, date, createTime }`
- `users` — `{ _openid, nickName, avatarUrl, allowFollow }` (created/patched by `login`; `allowFollow` set by `setAllowFollow`)
- `categories` — per-user copy of the 8 builtin categories (seeded by `login` on first run)
- `follows` — `{ followerOpenid, targetOpenid, alias, targetNickName, targetAvatar, followerNickName, followerAvatar, status: pending|accepted|rejected|cancelled, createdAt }` (nickName/avatar snapshots taken at request/approve time)

Permission: 「仅创建者可读写」(owner-only) on all collections; writes always go through cloud functions that inject `OPENID`.

## Conventions

- Follow the existing file style: 2-space indent, no semicolons, Chinese comments are normal.
- Commit messages are conventional-commits style, often in Chinese (`feat:`/`fix:`/`docs:`/`revert:`).
- `style: "v2"` is set in `app.json` — do not revert.
