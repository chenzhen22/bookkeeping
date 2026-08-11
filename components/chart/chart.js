const { formatYuan } = require('../../utils/format.js');
const RING_COLORS = ['#3eb575', '#8fd3a8', '#cfe9d9', '#a8d5c0', '#e8f7ef', '#bfe3cf', '#d9efe2', '#eef2f5'];

Component({
  properties: {
    type: { type: String, value: 'ring' },            // ring | bar
    ringData: { type: Array, value: [] },             // [{category, amount, meta:{name,icon}}]
    barData: { type: Array, value: [] },              // [{label, amount}]
    total: { type: Number, value: 0 }
  },
  data: { canvasId: '' },
  lifetimes: {
    attached() {
      this.setData({ canvasId: 'c' + Math.floor(Math.random() * 1e9) }, () => this.draw());
    }
  },
  observers: {
    'ringData, barData, total': function () { this.draw(); }
  },
  methods: {
    draw() {
      const id = this.data.canvasId;
      if (!id) return;
      const query = this.createSelectorQuery();
      query.select('#' + id).fields({ node: true, size: true }).exec(res => {
        if (!res[0]) return;
        const canvas = res[0].node;
        if (!canvas) return;
        const ctx = canvas.getContext('2d');
        const dpr = wx.getSystemInfoSync().pixelRatio;
        canvas.width = res[0].width * dpr;
        canvas.height = res[0].height * dpr;
        ctx.scale(dpr, dpr);
        const w = res[0].width, h = res[0].height;
        if (this.data.type === 'ring') this.drawRing(ctx, w, h);
        else this.drawBar(ctx, w, h);
      });
    },
    drawRing(ctx, w, h) {
      const r = h / 2 - 6;
      const cx = r + 10, cy = h / 2;
      let start = -Math.PI / 2;
      const total = this.data.total || 0;
      if (total <= 0) return;
      this.data.ringData.forEach((seg, i) => {
        const ang = (seg.amount / total) * Math.PI * 2;
        ctx.beginPath();
        ctx.arc(cx, cy, r, start, start + ang);
        ctx.lineWidth = 14;
        ctx.strokeStyle = RING_COLORS[i % RING_COLORS.length];
        ctx.stroke();
        start += ang;
      });
      ctx.fillStyle = '#9aa5b1';
      ctx.font = '10px sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('支出', cx, cy - 6);
      ctx.fillStyle = '#1a2b33';
      ctx.font = 'bold 12px sans-serif';
      ctx.fillText('¥' + formatYuan(total), cx, cy + 10);
    },
    drawBar(ctx, w, h) {
      const data = this.data.barData || [];
      if (!data.length) return;
      const max = Math.max.apply(null, data.map(d => d.amount).concat([1]));
      const bw = w / data.length;
      const barW = bw * 0.5;
      data.forEach((d, i) => {
        const bh = (d.amount / max) * (h - 20);
        const x = i * bw + (bw - barW) / 2;
        const y = h - 12 - bh;
        ctx.fillStyle = (d.amount === max && max > 0) ? '#3eb575' : '#cfe9d9';
        ctx.fillRect(x, y, barW, Math.max(bh, 2));
      });
    }
  }
});
