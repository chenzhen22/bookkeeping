const test = require('node:test');
const assert = require('node:assert');
const { getTodayKey, hasWatchedAdToday, markWatchedToday } = require('../utils/ad.js');

// wx 存储桩：用内存对象模拟 wx.getStorageSync/setStorageSync
let store = {};
global.wx = {
  getStorageSync: (k) => store[k],
  setStorageSync: (k, v) => { store[k] = v; }
};

test('getTodayKey 输出 YYYY-MM-DD（月日补零，本地时区）', () => {
  assert.strictEqual(getTodayKey(new Date(2026, 7, 14, 10, 0, 0)), '2026-08-14');
  assert.strictEqual(getTodayKey(new Date(2026, 0, 5, 0, 0, 0)), '2026-01-05');
});

test('hasWatchedAdToday 空存储返回 false', () => {
  store = {};
  assert.strictEqual(hasWatchedAdToday(new Date(2026, 7, 14, 10, 0, 0)), false);
});

test('hasWatchedAdToday 存的是今天返回 true', () => {
  const now = new Date(2026, 7, 14, 10, 0, 0);
  store = { adWatchedDate: getTodayKey(now) };
  assert.strictEqual(hasWatchedAdToday(now), true);
});

test('hasWatchedAdToday 存的是昨天返回 false', () => {
  const now = new Date(2026, 7, 14, 10, 0, 0);
  const yesterday = new Date(2026, 7, 13, 10, 0, 0);
  store = { adWatchedDate: getTodayKey(yesterday) };
  assert.strictEqual(hasWatchedAdToday(now), false);
});

test('markWatchedToday 写今天后 hasWatchedAdToday 变 true', () => {
  store = {};
  const now = new Date(2026, 7, 14, 10, 0, 0);
  markWatchedToday(now);
  assert.strictEqual(store.adWatchedDate, '2026-08-14');
  assert.strictEqual(hasWatchedAdToday(now), true);
});
