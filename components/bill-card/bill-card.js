const { parseToCents, formatYuan } = require('../../utils/format.js');
Component({
  properties: {
    visible: { type: Boolean, value: false },
    categories: { type: Array, value: [] },
    editBill: { type: Object, value: null } // 非空=编辑模式
  },
  data: {
    amountStr: '',      // 显示用输入串，如 '28.5'
    amountPristine: false, // 编辑模式打开时为 true：首次按键替换旧金额
    category: '',       // 选中分类 key
    note: '',
    date: '',           // yyyy-mm-dd
    catName: ''
  },
  observers: {
    'visible': function (v) {
      // 打开时若非编辑模式，重置为干净状态（避免上次编辑残留）
      if (v && !(this.data.editBill && this.data.editBill._id)) {
        const first = this.data.categories[0] || {};
        this.setData({
          amountStr: '',
          amountPristine: false,
          note: '',
          date: this.toInput(new Date()),
          category: first.key || '',
          catName: first.name || ''
        });
      }
    },
    'editBill': function (b) {
      if (b && b._id) {
        const cat = (this.data.categories.find(c => c.key === b.category) || {});
        this.setData({
          amountStr: formatYuan(b.amount),
          amountPristine: true,   // 旧金额已显示，首次按键=替换而非追加
          category: b.category,
          note: b.note || '',
          date: this.toInput(new Date(b.date)),
          catName: cat.name || ''
        });
      }
    },
    'categories': function (cats) {
      if (!this.data.category && cats.length) {
        this.setData({ category: cats[0].key, catName: cats[0].name });
      }
    }
  },
  methods: {
    toInput(d) {
      const p = n => String(n).padStart(2, '0');
      return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}`;
    },
    pickCat(e) {
      const { key, name } = e.currentTarget.dataset;
      this.setData({ category: key, catName: name });
    },
    onNote(e) { this.setData({ note: e.detail.value }); },
    onDate(e) { this.setData({ date: e.detail.value }); },
    onKey(e) {
      const { key } = e.detail;
      let s = this.data.amountStr;
      let pristine = this.data.amountPristine;
      if (key === 'back') {
        if (pristine) { s = ''; pristine = false; }   // 编辑态首次退格=清空旧金额
        else s = s.slice(0, -1);
      } else if (key === 'dot') {
        if (pristine) { s = '0.'; pristine = false; }
        else if (!s.includes('.')) s += '.';
      } else if (key === 'plus' || key === 'again') {
        this.commit(true); return;
      } else if (key === 'done') {
        this.commit(false); return;
      } else {
        // 数字键
        if (pristine) { s = key; pristine = false; }  // 编辑态首次按数字=替换旧金额
        else {
          // 已有两位小数则不再追加，避免 parseToCents 判非法
          if (/\.\d{2}$/.test(s)) return;
          s = s + key;
        }
      }
      // 规整：避免前导双零、多小数点
      if (s.includes('.')) {
        const [i, d] = s.split('.');
        s = i.replace(/^0+(?=\d)/, '') + '.' + d;
      } else {
        s = s.replace(/^0+(?=\d)/, '');
      }
      this.setData({ amountStr: s, amountPristine: pristine });
    },
    commit(again) {
      const cents = parseToCents(this.data.amountStr);
      console.log('[bill-card] commit', { cents, category: this.data.category, again, date: this.data.date });
      if (cents <= 0) {
        wx.showToast({ title: '请输入金额', icon: 'none' });
        return;
      }
      if (!this.data.category) {
        wx.showToast({ title: '请选分类', icon: 'none' });
        return;
      }
      const payload = {
        amount: cents,
        category: this.data.category,
        note: this.data.note,
        date: this.data.date ? new Date(this.data.date + 'T00:00:00') : new Date(),
        again
      };
      if (this.data.editBill && this.data.editBill._id) {
        payload._id = this.data.editBill._id;
      }
      this.triggerEvent('save', payload);
      if (again) {
        this.setData({ amountStr: '', amountPristine: false, note: '' });
      } else {
        this.setData({ amountStr: '', amountPristine: false, note: '', date: this.toInput(new Date()) });
      }
    },
    onClose() { this.triggerEvent('close'); },
    noop() {} // 遮罩点击不关闭(防误触)，由关闭按钮关
  }
});
