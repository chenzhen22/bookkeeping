Component({
  data: {
    keys: [
      { k: '7', t: '7' }, { k: '8', t: '8' }, { k: '9', t: '9' }, { k: 'back', t: '⌫' },
      { k: '4', t: '4' }, { k: '5', t: '5' }, { k: '6', t: '6' }, { k: 'plus', t: '+' },
      { k: '1', t: '1' }, { k: '2', t: '2' }, { k: '3', t: '3' }, { k: 'again', t: '再记' },
      { k: '0', t: '0' }, { k: 'dot', t: '.' }, { k: 'done', t: '完成' }
    ]
  },
  methods: {
    onTap(e) {
      const k = e.currentTarget.dataset.k;
      console.log('[numpad] press', k);
      this.triggerEvent('press', { key: k });
    }
  }
});
