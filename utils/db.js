const { getRange } = require('./date.js');

function callCloud(name, data = {}) {
  return new Promise((resolve, reject) => {
    wx.cloud.callFunction({
      name,
      data,
      success: (res) => resolve(res.result),
      fail: (err) => {
        console.error('云函数失败', name, err);
        reject(err);
      }
    });
  });
}

const getBillsRange = (start, end, targetOpenid) =>
  callCloud('getBills', { start: start.toISOString(), end: end.toISOString(), targetOpenid: targetOpenid || '' });

const getStats = (range, date, targetOpenid) => {
  const { start, end } = getRange(range, new Date(date));
  return callCloud('getStats', { range, start: start.toISOString(), end: end.toISOString(), targetOpenid: targetOpenid || '' });
};

const saveBill = (payload) => callCloud('saveBill', payload);
const deleteBill = (_id) => callCloud('deleteBill', { _id });

const shareQr = () => callCloud('shareQr');
const wxacode = () => callCloud('wxacode');
const requestFollow = (targetOpenid) => callCloud('requestFollow', { targetOpenid });
const listFollows = () => callCloud('listFollows');
const approveFollow = (_id) => callCloud('approveFollow', { _id });
const rejectFollow = (_id) => callCloud('rejectFollow', { _id });
const setAlias = (_id, alias) => callCloud('setAlias', { _id, alias });
const unfollow = (_id) => callCloud('unfollow', { _id });
const setAllowFollow = (allow) => callCloud('setAllowFollow', { allow });

const listChats = () => callCloud('listChats');
const sendMessage = (payload) => callCloud('sendMessage', payload);
const pullMessages = (peerOpenid) => callCloud('pullMessages', { peer: peerOpenid });
const sendReminder = (peerOpenid, content) => callCloud('sendReminder', { peer: peerOpenid, content });

const getStreak = () => callCloud('getStreak');
const subscribeReminder = () => callCloud('subscribeReminder');
const searchBills = (q) => callCloud('searchBills', q);

module.exports = {
  callCloud, getBillsRange, getStats, saveBill, deleteBill,
  shareQr, wxacode, requestFollow, listFollows, approveFollow, rejectFollow, setAlias, unfollow, setAllowFollow,
  listChats, sendMessage, pullMessages, sendReminder,
  getStreak, subscribeReminder, searchBills,
};
