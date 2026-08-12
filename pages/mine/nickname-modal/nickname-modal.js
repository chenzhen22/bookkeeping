Component({
  properties: {
    visible: { type: Boolean, value: false }
  },
  data: { value: '' },
  methods: {
    onClose() { this.triggerEvent('close'); },
    onInput(e) { this.setData({ value: e.detail.value }); },
    onConfirm() {
      const v = (this.data.value || '').trim();
      if (!v) { wx.showToast({ title: '请先填写薄荷账昵称', icon: 'none' }); return; }
      this.triggerEvent('confirm', { value: v });
    }
  }
});
