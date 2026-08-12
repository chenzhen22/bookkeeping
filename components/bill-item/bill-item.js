const { formatYuan } = require('../../utils/format.js');
Component({
  properties: {
    bill: { type: Object, value: {} },
    catMeta: { type: Object, value: {} }, // { food:{name:'餐饮',icon:'🍜'}, ... }
    readOnly: { type: Boolean, value: false }
  },
  data: {
    displayAmount: '',
    translateX: 0,    // 负=左滑露出编辑/删除
    moving: false,
    opened: false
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
      this._base = this.data.opened ? -150 : 0;
    },
    onTouchMove(e) {
      if (this.data.readOnly) return;
      const t = e.touches[0];
      const dx = t.clientX - this._startX;
      const dy = t.clientY - this._startY;
      if (Math.abs(dy) > Math.abs(dx)) return; // 纵向交给页面滚动
      let x = this._base + dx;
      if (x > 0) x = 0;
      if (x < -150) x = -150;   // 两按钮共 150px
      this.setData({ translateX: x, moving: true });
    },
    onTouchEnd() {
      if (this.data.readOnly) return;
      const opened = this.data.translateX < -75;
      this.setData({ translateX: opened ? -150 : 0, moving: false, opened });
    },
    onTap() {
      // 展开态下点行=收起，避免误触
      if (this.data.opened) { this.setData({ translateX: 0, opened: false }); return; }
      this.triggerEvent('tap', { bill: this.data.bill });
    },
    onEdit() {
      this.setData({ translateX: 0, opened: false });
      this.triggerEvent('edit', { bill: this.data.bill });
    },
    onDelete() {
      this.setData({ translateX: 0, opened: false });
      this.triggerEvent('delete', { bill: this.data.bill });
    }
  }
});
