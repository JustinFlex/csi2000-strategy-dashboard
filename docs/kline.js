class KLineChart {
  constructor(canvas, tooltip) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.tooltip = tooltip;
    this.colors = {
      ink: "#19243b", muted: "#69788f", grid: "#e9edf4", up: "#d64d55",
      down: "#13957c", buy: "#365de3", sell: "#c87024"
    };
    this.candles = [];
    this.markers = new Map();
    this.selected = null;
    this.drag = null;
    this.start = 0;
    this.end = -1;
    canvas.style.touchAction = "pan-y pinch-zoom";
    canvas.style.cursor = "crosshair";
    canvas.tabIndex = 0;
    if (!canvas.hasAttribute("aria-label")) {
      canvas.setAttribute("aria-label", "中证 2000 日线和回测买卖点，左右方向键逐日查看，Esc 关闭详情");
    }
    tooltip.style.pointerEvents = "none";
    tooltip.setAttribute("aria-live", "polite");
    this.bind();
    if (window.ResizeObserver) {
      this.observer = new ResizeObserver(() => this.draw());
      this.observer.observe(canvas);
    } else {
      window.addEventListener("resize", () => this.draw());
    }
  }

  setData(candles, trades) {
    this.candles = candles;
    this.markers.clear();
    for (const trade of trades) {
      for (const key of ["entry", "exit"]) {
        const day = trade[key + "_date"];
        const price = Number(trade[key + "_px"]);
        if (!Number.isFinite(price)) continue;
        if (!this.markers.has(day)) this.markers.set(day, []);
        this.markers.get(day).push({
          side: key === "entry" ? "buy" : "sell",
          price, timing: trade[key + "_timing"], strategy: trade.strategy, ret: trade.ret_pct
        });
      }
    }
    this.setRange(63);
  }

  setRange(count) {
    const n = count === "all" ? this.candles.length : Math.max(1, Math.round(Number(count) || 63));
    this.end = this.candles.length - 1;
    this.start = Math.max(0, this.end - n + 1);
    this.selected = null;
    this.draw();
  }

  move(start, count) {
    const next = Math.max(0, Math.min(this.candles.length - count, start));
    if (this.start === next && this.end === next + count - 1) return;
    this.start = next;
    this.end = next + count - 1;
    document.querySelectorAll('[data-range][aria-pressed="true"]').forEach(
      button => button.setAttribute("aria-pressed", "false")
    );
  }

  bind() {
    const c = this.canvas;
    const localX = e => e.clientX - c.getBoundingClientRect().left;
    const select = index => {
      if (this.selected === index) return;
      this.selected = index;
      this.draw();
    };
    const inspect = x => {
      if (!this.plot || x < this.plot.left || x > this.plot.right) return select(null);
      select(Math.min(this.end, this.start + Math.floor((x - this.plot.left) / this.plot.step)));
    };
    c.addEventListener("pointerdown", e => {
      if (!this.plot || !e.isPrimary || e.button !== 0) return;
      const x = localX(e);
      this.drag = { id: e.pointerId, x, start: this.start, moved: false };
      c.setPointerCapture(e.pointerId);
      inspect(x);
    });
    c.addEventListener("pointermove", e => {
      if (!e.isPrimary || !this.plot) return;
      const x = localX(e);
      if (!this.drag) return inspect(x);
      if (this.drag.id !== e.pointerId) return;
      const dx = this.drag.x - x;
      if (!this.drag.moved && Math.abs(dx) < 4) return;
      this.drag.moved = true;
      c.style.cursor = "grabbing";
      this.selected = null;
      this.move(this.drag.start + Math.round(dx / this.plot.step), this.end - this.start + 1);
      this.draw();
    });
    const finish = e => {
      if (this.drag?.id !== e.pointerId) return;
      const restore = !this.drag.moved && e.type === "pointerup";
      this.drag = null;
      c.style.cursor = "crosshair";
      if (c.hasPointerCapture(e.pointerId)) c.releasePointerCapture(e.pointerId);
      if (restore) inspect(localX(e));
      else select(null);
    };
    for (const name of ["pointerup", "pointercancel", "lostpointercapture"]) c.addEventListener(name, finish);
    c.addEventListener("pointerleave", e => {
      if (!this.drag && e.pointerType !== "touch") select(null);
    });
    c.addEventListener("blur", () => select(null));
    c.addEventListener("wheel", e => {
      if ((!e.ctrlKey && !e.metaKey) || !this.plot || !e.deltaY || this.drag) return;
      e.preventDefault();
      const { left, right } = this.plot;
      const anchor = Math.max(0, Math.min(1, (localX(e) - left) / (right - left)));
      const count = this.end - this.start + 1;
      const next = Math.min(this.candles.length, Math.max(12, Math.round(count * (e.deltaY > 0 ? 1.16 : 0.86))));
      this.move(this.start + Math.round(anchor * (count - next)), next);
      this.selected = null;
      this.draw();
    }, { passive: false });
    c.addEventListener("keydown", e => {
      if (e.key === "Escape") return select(null);
      if (!this.plot || !["ArrowLeft", "ArrowRight"].includes(e.key)) return;
      e.preventDefault();
      const next = this.selected === null ? this.end : this.selected + (e.key === "ArrowLeft" ? -1 : 1);
      const count = this.end - this.start + 1;
      if (next < this.start) this.move(next, count);
      if (next > this.end) this.move(next - count + 1, count);
      select(Math.max(this.start, Math.min(this.end, next)));
    });
  }

  line(x1, y1, x2, y2, color) {
    const ctx = this.ctx;
    ctx.strokeStyle = color;
    ctx.beginPath();
    ctx.moveTo(x1, y1);
    ctx.lineTo(x2, y2);
    ctx.stroke();
  }

  circle(x, y, r, fill, outline = 0) {
    const ctx = this.ctx;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fillStyle = fill;
    ctx.fill();
    if (outline) {
      ctx.strokeStyle = "#fff";
      ctx.lineWidth = outline;
      ctx.stroke();
      ctx.lineWidth = 1;
    }
  }

  draw() {
    const { width: w, height: h } = this.canvas.getBoundingClientRect();
    const ctx = this.ctx, colors = this.colors;
    this.tooltip.style.display = "none";
    this.plot = null;
    if (w < 90 || h < 100) return;
    const dpr = window.devicePixelRatio || 1;
    const pw = Math.round(w * dpr), ph = Math.round(h * dpr);
    if (this.canvas.width !== pw || this.canvas.height !== ph) {
      this.canvas.width = pw;
      this.canvas.height = ph;
    }
    ctx.setTransform(pw / w, 0, 0, ph / h, 0, 0);
    ctx.fillStyle = "#fff";
    ctx.fillRect(0, 0, w, h);
    ctx.textBaseline = "middle";
    ctx.font = '11px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.fillStyle = colors.muted;
    ctx.textAlign = "center";
    if (!this.candles.length) {
      ctx.fillText("暂无日线数据", w / 2, h / 2);
      return;
    }
    const left = w < 440 ? 41 : 49, right = w - 12, top = 10, bottom = h - 31;
    const count = this.end - this.start + 1;
    const step = (right - left) / count;
    const x = i => left + (i - this.start + 0.5) * step;
    let low = Infinity, high = -Infinity;
    const marks = [];
    for (let i = this.start; i <= this.end; i++) {
      const d = this.candles[i];
      low = Math.min(low, d.low);
      high = Math.max(high, d.high);
      for (const m of this.markers.get(d.date) || []) {
        marks.push({ ...m, i });
        low = Math.min(low, m.price);
        high = Math.max(high, m.price);
      }
    }
    const dense = marks.length * 15 > right - left;
    const margin = dense ? 10 : 28;
    const scale = Math.max(1, bottom - top - margin * 2) / (high - low || 1);
    const y = price => high === low ? (top + bottom) / 2 : top + margin + (high - price) * scale;
    this.plot = { left, right, step };
    const raw = Math.max(1, 58 / scale), unit = 10 ** Math.floor(Math.log10(raw));
    const tick = [1, 2, 2.5, 5, 10].find(t => t * unit >= raw) * unit;
    ctx.textAlign = "right";
    for (let value = Math.ceil((low - margin / scale) / tick) * tick; value <= high + margin / scale; value += tick) {
      const row = Math.round(y(value)) + 0.5;
      this.line(left, row, right, row, colors.grid);
      ctx.fillText(String(value), left - 8, row);
    }
    ctx.textAlign = "center";
    const long = count > 250;
    const ticks = Math.min(count, 9, Math.max(2, Math.floor((right - left) / (long ? 80 : 65))));
    for (let i = 0; i < ticks; i++) {
      const index = this.start + Math.round(i * (count - 1) / Math.max(1, ticks - 1));
      const date = this.candles[index].date;
      const label = long ? date.slice(0, 7) : date.slice(5);
      const offset = ctx.measureText(label).width / 2;
      ctx.fillText(label, Math.min(w - offset - 1, Math.max(left, x(index))), bottom + 18);
    }
    const body = Math.min(16, Math.max(1 / dpr, step * 0.63));
    for (let i = this.start; i <= this.end; i++) {
      const d = this.candles[i];
      const color = d.close >= d.open ? colors.up : colors.down;
      const cx = x(i);
      ctx.lineWidth = Math.min(1, Math.max(1 / dpr, step));
      this.line(cx, y(d.high), cx, y(d.low), color);
      ctx.fillStyle = color;
      ctx.fillRect(cx - body / 2, y(Math.max(d.open, d.close)), body, Math.max(1, Math.abs(d.close - d.open) * scale));
    }
    ctx.lineWidth = 1;
    if (this.selected !== null) {
      const cx = x(this.selected), cy = y(this.candles[this.selected].close);
      ctx.setLineDash([3, 4]);
      this.line(cx, top, cx, bottom, "#8797af");
      this.line(left, cy, right, cy, "#8797af");
      ctx.setLineDash([]);
      this.circle(cx, cy, 4, colors.ink, 1.5);
    }
    this.drawMarkers(marks, dense, step, x, y);
    if (this.selected !== null) this.showTooltip(x(this.selected), w, h);
  }

  drawMarkers(marks, dense, step, x, y) {
    const ctx = this.ctx;
    ctx.font = "700 10px -apple-system, BlinkMacSystemFont, sans-serif";
    const labels = [];
    // Anchor each dot to the exact fill. Move only its label, clear of nearby wicks.
    for (const m of marks) {
      const cx = x(m.i), cy = y(m.price), color = this.colors[m.side];
      const buy = m.side === "buy";
      if (!dense) {
        const radius = Math.ceil(10 / step);
        let edge = cy;
        for (let j = Math.max(this.start, m.i - radius); j <= Math.min(this.end, m.i + radius); j++) {
          const bar = this.candles[j];
          edge = buy ? Math.max(edge, y(bar.low)) : Math.min(edge, y(bar.high));
        }
        const ly = edge + (buy ? 15 : -15);
        if (!labels.some(p => Math.abs(cx - p.x) < 20 && Math.abs(ly - p.y) < 20)) {
          this.line(cx, cy, cx, ly, color);
          labels.push({ x: cx, y: ly, buy, color });
        }
      }
      this.circle(cx, cy, m.i === this.selected ? 4.5 : dense ? 1.8 : 3, color, dense ? 0.6 : 1);
    }
    for (const p of labels) {
      this.circle(p.x, p.y, 9, p.color, 1.5);
      ctx.fillStyle = "#fff";
      ctx.fillText(p.buy ? "B" : "S", p.x, p.y + 0.5);
    }
  }

  showTooltip(x, w, h) {
    const d = this.candles[this.selected], t = this.tooltip;
    const prev = this.candles[this.selected - 1]?.close;
    const row = (name, value, percent = false) => {
      const line = document.createElement("div");
      line.className = "tooltip-row";
      const label = document.createElement("span"), num = document.createElement("b");
      label.textContent = name;
      const v = Number.isFinite(value) ? Number(value.toFixed(2)) : null;
      num.textContent = v === null ? "—" : (percent && v > 0 ? "+" : "") + v.toFixed(2) + (percent ? "%" : "");
      if (percent && v) num.style.color = v > 0 ? this.colors.up : this.colors.down;
      line.append(label, num);
      t.append(line);
    };
    const title = document.createElement("strong");
    title.textContent = d.date;
    t.replaceChildren(title);
    row("较昨收", prev > 0 ? (d.close / prev - 1) * 100 : null, true);
    row("开盘", d.open);
    row("最高", d.high);
    row("最低", d.low);
    row("收盘", d.close);
    for (const m of this.markers.get(d.date) || []) {
      const side = m.side === "buy" ? "买入" : "卖出";
      row(m.strategy + " · " + (m.timing === "open" ? "开盘" : "收盘") + side, m.price);
      row("本笔最终收益", m.ret, true);
    }
    Object.assign(t.style, {
      display: "block", minWidth: "0", width: this.markers.has(d.date) ? "218px" : "166px",
      maxWidth: (w - 12) + "px", boxSizing: "border-box"
    });
    const left = x > w / 2 ? x - t.offsetWidth - 15 : x + 15;
    t.style.left = Math.max(6, Math.min(left, w - t.offsetWidth - 6)) + "px";
    t.style.top = Math.max(4, Math.min(12, h - t.offsetHeight - 6)) + "px";
  }
}
