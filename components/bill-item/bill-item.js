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
