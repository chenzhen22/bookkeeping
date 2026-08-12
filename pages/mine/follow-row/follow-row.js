Component({
  properties: { item: { type: Object, value: {} } },
  data: { translateX: 0, moving: false, opened: false },
  methods: {
    onTouchStart(e) {
      const t = e.touches[0];
      this._startX = t.clientX;
      this._startY = t.clientY;
      this._base = this.data.opened ? -150 : 0; // 两按钮共 150px
    },
    onTouchMove(e) {
      const t = e.touches[0];
      const dx = t.clientX - this._startX;
      const dy = t.clientY - this._startY;
      if (Math.abs(dy) > Math.abs(dx)) return; // 纵向交给页面滚动
      let x = this._base + dx;
      if (x > 0) x = 0;
      if (x < -150) x = -150;
      this.setData({ translateX: x, moving: true });
    },
    onTouchEnd() {
      const opened = this.data.translateX < -75;
      this.setData({ translateX: opened ? -150 : 0, moving: false, opened });
    },
    onTap() {
      if (this.data.opened) { this.setData({ translateX: 0, opened: false }); return; }
      this.triggerEvent('pick', { _id: this.data.item._id });
    },
    onEdit() {
      this.setData({ translateX: 0, opened: false });
      this.triggerEvent('edit', { _id: this.data.item._id });
    },
    onUnfollow() {
      this.setData({ translateX: 0, opened: false });
      this.triggerEvent('unfollow', { _id: this.data.item._id });
    }
  }
});
