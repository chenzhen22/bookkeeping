const { formatYuan } = require('../../utils/format.js');
Component({
  properties: {
    bill: { type: Object, value: {} },
    catMeta: { type: Object, value: {} }, // { food:{name:'餐饮',icon:'🍜'}, ... }
    readOnly: { type: Boolean, value: false }
  },
  data: {
    displayAmount: '',
    translateX: 0,    // 正=右滑露出编辑，负=左滑露出删除
    moving: false,
    opened: ''       // '' | 'edit' | 'del'
  },
  observers: {
    'bill': function (bill) {
      this.setData({ displayAmount: '¥ ' + formatYuan(bill.amount || 0) });
    }
  },
  methods: {
    onTouchStart(e) {
      if (this.data.readOnly) return;
      const t = e.touches[0];
      this._startX = t.clientX;
      this._startY = t.clientY;
      this._base = this.data.translateX;
    },
    onTouchMove(e) {
      if (this.data.readOnly) return;
      const t = e.touches[0];
      const dx = t.clientX - this._startX;
      const dy = t.clientY - this._startY;
      if (Math.abs(dy) > Math.abs(dx)) return; // 纵向交给页面滚动
      let x = this._base + dx;
      if (x > 72) x = 72;       // 最多右滑 72px 露编辑
      if (x < -72) x = -72;     // 最多左滑 72px 露删除
      this.setData({ translateX: x, moving: true });
    },
    onTouchEnd() {
      if (this.data.readOnly) return;
      let opened = '', x = 0;
      if (this.data.translateX <= -36) { opened = 'del'; x = -72; }
      else if (this.data.translateX >= 36) { opened = 'edit'; x = 72; }
      this.setData({ translateX: x, moving: false, opened });
    },
    onTap() {
      // 展开态下点行=收起，避免误触
      if (this.data.opened) { this.setData({ translateX: 0, opened: '' }); return; }
      this.triggerEvent('tap', { bill: this.data.bill });
    },
    onEdit() {
      this.setData({ translateX: 0, opened: '' });
      this.triggerEvent('edit', { bill: this.data.bill });
    },
    onDelete() {
      this.setData({ translateX: 0, opened: '' });
      this.triggerEvent('delete', { bill: this.data.bill });
    }
  }
});
