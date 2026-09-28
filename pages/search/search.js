const { searchBills } = require('../../utils/db.js');
const { BUILTIN_CATEGORIES } = require('../../constants/categories.js');
const { formatYuan } = require('../../utils/format.js');
const { track } = require('../../utils/track.js');

const catMeta = {};
BUILTIN_CATEGORIES.forEach(c => { catMeta[c.key] = { name: c.name, icon: c.icon }; });

Page({
  data: {
    keyword: '',
    catIndex: 0,
    catOptions: ['全部分类'],
    minYuan: '',
    maxYuan: '',
    loading: false,
    groups: [],
    total: 0,
    catMeta
  },
  onLoad() {
    const catOptions = ['全部分类'].concat(BUILTIN_CATEGORIES.map(c => c.name));
    this.setData({ catOptions });
  },
  onKeyword(e) { this.setData({ keyword: e.detail.value }); },
  onMin(e) { this.setData({ minYuan: e.detail.value }); },
  onMax(e) { this.setData({ maxYuan: e.detail.value }); },
  onCatChange(e) { this.setData({ catIndex: +e.detail.value }); },
  catKeyByIndex(i) { return i === 0 ? '' : BUILTIN_CATEGORIES[i - 1].key; },

  async doSearch() {
    if (this.data.loading) return;
    const keyword = this.data.keyword.trim();
    const category = this.catKeyByIndex(this.data.catIndex);
    const minYuan = parseFloat(this.data.minYuan);
    const maxYuan = parseFloat(this.data.maxYuan);
    const min = Number.isFinite(minYuan) ? Math.round(minYuan * 100) : undefined;
    const max = Number.isFinite(maxYuan) ? Math.round(maxYuan * 100) : undefined;
    if (min !== undefined && max !== undefined && min > max) {
      wx.showToast({ title: '金额下限不能大于上限', icon: 'none' });
      return;
    }
    this.setData({ loading: true });
    try {
      const r = await searchBills({ keyword, category, min, max });
      if (!r || !r.ok) {
        wx.showToast({ title: (r && r.error) || '搜索失败', icon: 'none' });
        this.setData({ loading: false, groups: [], total: 0 });
        return;
      }
      const groups = this.groupBills(r.bills || []);
      this.setData({ groups, total: (r.bills || []).length, loading: false });
      track('bill_search', { hasKeyword: !!keyword, hasCat: !!category, hasAmt: min !== undefined || max !== undefined });
    } catch (e) {
      wx.showToast({ title: '搜索失败', icon: 'none' });
      this.setData({ loading: false });
    }
  },

  groupBills(bills) {
    const map = {}, order = [];
    bills.forEach(b => {
      const d = new Date(b.date);
      const key = `${d.getFullYear()}/${String(d.getMonth() + 1).padStart(2, '0')}/${String(d.getDate()).padStart(2, '0')}`;
      if (!map[key]) { map[key] = { dateLabel: key, dayTotal: 0, dayTotalLabel: '0.00', items: [] }; order.push(key); }
      map[key].dayTotal += b.amount;
      map[key].dayTotalLabel = formatYuan(map[key].dayTotal);
      map[key].items.push(b);
    });
    return order.map(k => map[k]);
  },

  clearSearch() {
    this.setData({ keyword: '', catIndex: 0, minYuan: '', maxYuan: '', groups: [], total: 0 });
  },
  back() { wx.navigateBack(); }
});
