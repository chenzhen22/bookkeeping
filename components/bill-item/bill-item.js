const { formatYuan } = require('../../utils/format.js');
Component({
  properties: {
    bill: { type: Object, value: {} },
    catMeta: { type: Object, value: {} }, // { food:{name:'餐饮',icon:'🍜'}, ... }
    readOnly: { type: Boolean, value: false }
  },
  data: {
    displayAmount: '',
    translateX: 0,    // 当前行偏移（负=向左露出删除）
    moving: false,    // 拖动中：禁用过渡，跟手
    opened: false     // 删除按钮是否已展开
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
      this._base = this.data.opened ? -72 : 0; // 滑动起点基于当前展开态
    },
    onTouchMove(e) {
      if (this.data.readOnly) return;
      const t = e.touches[0];
      const dx = t.clientX - this._startX;
      const dy = t.clientY - this._startY;
      if (Math.abs(dy) > Math.abs(dx)) return; // 纵向交给页面滚动
      let x = this._base + dx;
      if (x > 0) x = 0;            // 不能向右滑过头
      if (x < -72) x = -72;       // 最多露出 72px 删除按钮
      this.setData({ translateX: x, moving: true });
    },
    onTouchEnd() {
      if (this.data.readOnly) return;
      // 滑过半即展开，否则回弹
      const opened = this.data.translateX < -36;
      this.setData({ translateX: opened ? -72 : 0, moving: false, opened });
    },
    onTap() {
      // 展开态下点行=收起，避免误触编辑
      if (this.data.opened) { this.setData({ translateX: 0, opened: false }); return; }
      this.triggerEvent('tap', { bill: this.data.bill });
    },
    onLong() {
      if (this.data.readOnly) return;
      if (this.data.opened) return;
      this.triggerEvent('longpress', { bill: this.data.bill });
    },
    onDelete() {
      this.triggerEvent('delete', { bill: this.data.bill });
      this.setData({ translateX: 0, opened: false });
    }
  }
});
