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

const getBillsRange = (start, end) =>
  callCloud('getBills', { start: start.toISOString(), end: end.toISOString() });

const getStats = (range, date) =>
  callCloud('getStats', { range, date: new Date(date).toISOString() });

const saveBill = (payload) => callCloud('saveBill', payload);

const deleteBill = (_id) => callCloud('deleteBill', { _id });

module.exports = { callCloud, getBillsRange, getStats, saveBill, deleteBill };
