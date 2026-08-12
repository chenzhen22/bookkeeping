Component({
  properties: {
    visible: { type: Boolean, value: false },
    incoming: { type: Array, value: [] },
    following: { type: Array, value: [] }
  },
  methods: {
    onClose() { this.triggerEvent('close'); },
    onApprove(e) { this.triggerEvent('approve', { _id: e.currentTarget.dataset.id }); },
    onReject(e) { this.triggerEvent('reject', { _id: e.currentTarget.dataset.id }); },
    onPick(e) { this.triggerEvent('pick', { _id: e.currentTarget.dataset.id }); },
    onAlias(e) { this.triggerEvent('alias', { _id: e.currentTarget.dataset.id }); },
    onUnfollow(e) { this.triggerEvent('unfollow', { _id: e.currentTarget.dataset.id }); },
    onMe() { this.triggerEvent('me'); }
  }
});
