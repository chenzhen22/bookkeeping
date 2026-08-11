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
