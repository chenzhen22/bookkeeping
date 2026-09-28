const { parseToCents, formatYuan } = require('../../utils/format.js');

const WEEK = ['周日', '周一', '周二', '周三', '周四', '周五', '周六'];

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
    dateLabel: '',      // 友好显示，如「今天 8月12日 周三」
    catName: '',
    submitting: false,  // 保存进行中，防重复提交
    maxDate: ''         // 日期选择上限=今天 yyyy-mm-dd
  },
  observers: {
    'visible': function (v) {
      // 打开时若非编辑模式，重置为干净状态（避免上次编辑残留）
      const today = this.toInput(new Date());
      this.setData({ maxDate: today, submitting: false });
      // 仅干净新增（无预填模板/编辑对象）才重置；模板预填由 editBill observer 负责填充
      if (v && !this.data.editBill) {
        const first = this.data.categories[0] || {};
        this.setData({
          amountStr: '',
          amountPristine: false,
          note: '',
          date: today,
          dateLabel: this.fmtDateLabel(today),
          category: first.key || '',
          catName: first.name || ''
        });
      }
    },
    'editBill': function (b) {
      if (!b) return; // 清空为 null 时由 visible observer 重置为干净新增
      if (b._id) {
        // 编辑已有账单
        const cat = (this.data.categories.find(c => c.key === b.category) || {});
        const d = this.toInput(new Date(b.date));
        this.setData({
          amountStr: formatYuan(b.amount),
          amountPristine: true,   // 旧金额已显示，首次按键=替换而非追加
          category: b.category,
          note: b.note || '',
          date: d,
          dateLabel: this.fmtDateLabel(d),
          catName: cat.name || ''
        });
      } else {
        // 模板预填（快捷再记）：新增模式，金额/分类/备注已填好，日期默认今天，首次按键=替换金额
        const cat = (this.data.categories.find(c => c.key === b.category) || {});
        const today = this.toInput(new Date());
        this.setData({
          amountStr: formatYuan(b.amount),
          amountPristine: true,
          category: b.category,
          note: b.note || '',
          date: today,
          dateLabel: this.fmtDateLabel(today),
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
    fmtDateLabel(ymd) {
      if (!ymd) return '今天';
      const d = new Date(ymd + 'T00:00:00');
      const now = new Date();
      const same = d.getFullYear() === now.getFullYear()
        && d.getMonth() === now.getMonth()
        && d.getDate() === now.getDate();
      return (same ? '今天 ' : '') + (d.getMonth() + 1) + '月' + d.getDate() + '日 ' + WEEK[d.getDay()];
    },
    pickCat(e) {
      const { key, name } = e.currentTarget.dataset;
      this.setData({ category: key, catName: name });
    },
    onNote(e) { this.setData({ note: e.detail.value }); },
    onDate(e) {
      let v = e.detail.value;
      // 防御：选择日期不得晚于今天
      if (this.data.maxDate && v > this.data.maxDate) v = this.data.maxDate;
      this.setData({ date: v, dateLabel: this.fmtDateLabel(v) });
    },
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
      if (this.data.submitting) return; // 保存进行中，忽略重复提交
      const cents = parseToCents(this.data.amountStr);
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
      this.setData({ submitting: true }); // 锁定，等待父组件 saveDone() 复位
      this.triggerEvent('save', payload);
      if (again) {
        this.setData({ amountStr: '', amountPristine: false, note: '' });
      } else {
        this.setData({ amountStr: '', amountPristine: false, note: '', date: this.toInput(new Date()) });
      }
    },
    // 父组件保存结束（成功/失败）后调用，解除锁定
    saveDone() { this.setData({ submitting: false }); },
    onClose() { this.triggerEvent('close'); },
    noop() {} // 遮罩点击不关闭(防误触)，由关闭按钮关
  }
});
