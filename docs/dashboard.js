"use strict";
(() => {
  const $ = id => document.getElementById(id);
  const all = query => [...document.querySelectorAll(query)];
  const escape = value => String(value ?? "—").replace(/[&<>"']/g, c =>
    ({"&":"&amp;", "<":"&lt;", ">":"&gt;", '"':"&quot;", "'":"&#39;"}[c]));
  const signed = n => (n > 0 ? "+" : "") + n.toFixed(2) + "%";
  const week = iso => "周" + "日一二三四五六"[new Date(iso + "T00:00:00Z").getUTCDay()];
  const shortDay = iso => iso ? iso.slice(5).replace("-", "/") + " " + week(iso) : "待确认";
  const dotted = iso => iso.replaceAll("-", ".");
  const names = {csi1000:"中证 1000", csi2000:"中证 2000", etf159531:"159531 ETF", csi300:"沪深 300",
    csi500:"中证 500", hsi:"恒生指数", hktech:"恒生科技", dji:"道琼斯", ftse:"富时 100"};
  const plots = ["overview", "signals", "trades"];
  const pageSize = 12;
  let data, observation, asset = 1, zoom = 0, plot = "nav", filter = "全部", page = 0;
  let busy = false, lastCheck = 0, stale = false;
  const kline = new KLineChart($("klineCanvas"), $("klineTooltip"));

  function buttons(key, change) {
    const group = all("[data-" + key + "]");
    group.forEach(el => {
      if (!el.hasAttribute("aria-pressed")) el.setAttribute("aria-pressed", "false");
      el.onclick = () => {
        group.forEach(other => other.setAttribute("aria-pressed", String(other === el)));
        change(el.dataset[key]);
      };
    });
  }

  function route() {
    const view = plots.find(name => location.hash === "#" + name) || "overview";
    plots.forEach(name => $(name).hidden = name !== view);
    $("assets").hidden = view !== "overview";
    all("nav a").forEach(link => {
      if (link.hash === "#" + view) link.setAttribute("aria-current", "page");
      else link.removeAttribute("aria-current");
    });
    window.scrollTo(0, 0);
  }

  // Keep actual close-to-close steps, including every session with zero exposure.
  class Equity {
    constructor(canvas, tip) {
      this.canvas = canvas;
      this.tip = tip;
      this.cursor = null;
      this.values = [];
      const hover = event => {
        if (!this.values.length) return;
        const x = event.clientX - canvas.getBoundingClientRect().left;
        this.show(Math.round((x - this.left) / this.interval));
      };
      canvas.addEventListener("pointerdown", hover);
      canvas.addEventListener("pointermove", hover);
      canvas.addEventListener("pointerleave", e => { if (e.pointerType !== "touch") this.show(null); });
      canvas.addEventListener("blur", () => this.show(null));
      canvas.addEventListener("keydown", e => {
        if (e.key === "Escape") this.show(null);
        if (!["ArrowLeft", "ArrowRight"].includes(e.key)) return;
        e.preventDefault();
        this.show(this.cursor === null ? this.values.length - 1 : this.cursor + (e.key === "ArrowLeft" ? -1 : 1));
      });
      new ResizeObserver(() => this.draw()).observe(canvas);
    }
    set(series) {
      let high = 1;
      const points = series.daily.map(p => {
        high = Math.max(high, p.nav);
        return {...p, dd: (p.nav / high - 1) * 100};
      });
      const until = new Date(points.at(-1).date + "T00:00:00Z");
      const month = until.getUTCMonth() - zoom;
      const start = new Date(Date.UTC(until.getUTCFullYear(), month, 1));
      const lastDay = new Date(Date.UTC(until.getUTCFullYear(), month + 1, 0)).getUTCDate();
      start.setUTCDate(Math.min(lastDay, until.getUTCDate()));
      this.values = zoom ? points.filter(p => p.date >= start.toISOString().slice(0,10)) : points;
      this.cursor = null;
      const label = plot === "nav" ? "组合净值" : "相对历史峰值的回撤";
      this.canvas.setAttribute("aria-label", label + "，" + this.values[0].date + " 至 " + points.at(-1).date + "，左右键逐日查看");
      this.draw();
    }
    show(index) {
      this.cursor = index === null ? null : Math.max(0, Math.min(this.values.length - 1, index));
      this.draw();
    }
    draw() {
      const points = this.values, canvas = this.canvas;
      const w = canvas.clientWidth, h = canvas.clientHeight;
      if (!points.length || w < 100 || h < 100) return;
      const dpi = devicePixelRatio || 1, ctx = canvas.getContext("2d");
      if (canvas.width !== Math.round(w*dpi) || canvas.height !== Math.round(h*dpi)) {
        canvas.width = Math.round(w*dpi);
        canvas.height = Math.round(h*dpi);
      }
      ctx.setTransform(dpi, 0, 0, dpi, 0, 0);
      ctx.clearRect(0, 0, w, h);
      const dd = plot === "dd";
      const color = dd ? "#c16b30" : "#315fe8";
      const left = this.left = dd ? 52 : 41, right = w - 12, top = 14, bottom = h - 31;
      const interval = this.interval = (right - left) / Math.max(1, points.length - 1);
      const input = points.map(p => p[plot]);
      let lo = Math.min(...input), hi = dd ? 0 : Math.max(...input);
      if (hi === lo) { lo -= dd ? 1 : .02; if (!dd) hi += .02; }
      const raw = (hi-lo) / 4;
      const unit = 10 ** Math.floor(Math.log10(raw));
      const step = [1,1.5,2,2.5,3,4,5,6,8,10].map(n => n*unit).find(n => n >= raw);
      const min = Math.floor(lo/step)*step, max = Math.ceil(hi/step)*step;
      const y = n => top + (max-n)/(max-min) * (bottom-top);
      const x = i => left + i*interval;
      const line = (x1,y1,x2,y2) => {
        ctx.beginPath(); ctx.moveTo(x1,y1); ctx.lineTo(x2,y2); ctx.stroke();
      };
      ctx.font = '12px -apple-system, BlinkMacSystemFont, "Helvetica Neue", sans-serif';
      ctx.textBaseline = "middle";
      ctx.fillStyle = "#73829a";
      ctx.strokeStyle = "#e4eaf3";
      ctx.lineWidth = 1;
      ctx.setLineDash([3,4]);
      for (let i = 0; i <= Math.round((max-min)/step); i++) {
        const tick = min + i*step;
        const ty = Math.round(y(tick))+.5;
        line(left,ty,right,ty);
        ctx.textAlign = "left";
        const label = dd ? Number(tick.toFixed(2))+"%" : tick.toFixed(step < .01 ? 3 : 2);
        ctx.fillText(label,0,ty, left-6);
      }
      ctx.setLineDash([]);
      const count = Math.min(points.length, Math.min(7, Math.max(3, Math.floor((right-left)/98)+1)));
      for (let i=0; i<count; i++) {
        const pos = Math.round((points.length-1)*i/(count-1 || 1));
        const d = points[pos].date;
        ctx.textAlign = i === 0 ? "left" : i === count-1 ? "right" : "center";
        const tick = points.length < 140 ? d.slice(5).replace("-", "/") : d.slice(0, 7).replace("-", ".");
        ctx.fillText(tick, x(pos), h-8);
      }
      const gradient = ctx.createLinearGradient(0,top,0,bottom);
      gradient.addColorStop(0,color+"36");
      gradient.addColorStop(1,color+"03");
      ctx.lineWidth = w < 450 ? 2 : 2.4;
      ctx.lineJoin = ctx.lineCap = "round";
      ctx.strokeStyle = color;
      ctx.beginPath();
      input.forEach((n,i) => i ? ctx.lineTo(x(i), y(n)) : ctx.moveTo(x(i), y(n)));
      ctx.stroke();
      ctx.lineTo(right, dd ? top : bottom);
      ctx.lineTo(left, dd ? top : bottom);
      ctx.closePath();
      ctx.fillStyle = gradient; ctx.fill();
      const idx = this.cursor ?? input.length-1;
      const px = x(idx), py = y(input[idx]);
      this.tip.style.display = this.cursor === null ? "none" : "block";
      if (this.cursor !== null) {
        ctx.strokeStyle = "#8e9fc1"; ctx.lineWidth = 1; ctx.setLineDash([3,3]);
        line(px,top,px,bottom); ctx.setLineDash([]);
        const point = points[idx];
        this.tip.innerHTML = "<strong>" + escape(point.date) + "</strong>" +
          [["净值",point.nav.toFixed(4)],["累计收益",signed((point.nav-1)*100)],["回撤",point.dd.toFixed(2)+"%"]]
            .map(([key,val]) => '<div class="tooltip-row"><span>'+key+'</span><b>'+val+'</b></div>').join("");
        this.tip.style.left = Math.max(1, px + 14 + this.tip.offsetWidth > w ? px-this.tip.offsetWidth-14 : px+14)+"px";
        this.tip.style.top = Math.min(h-this.tip.offsetHeight-2, Math.max(0,py-50))+"px";
      }
      for (const [radius,fill] of [[9,color+"22"],[5.5,"white"],[4,color]]) {
        ctx.fillStyle=fill; ctx.beginPath(); ctx.arc(px,py,radius,0,Math.PI*2); ctx.fill();
      }
    }
  }
  const equity = new Equity($("curve"), $("curveTip"));

  function renderAsset() {
    if (!data) return;
    const row = data.performance[asset];
    const values = [["年化收益",row.ann_return],["最大回撤",row.max_dd],["夏普比率",row.sharpe],
      ["卡玛比率",row.calmar],["已平仓交易",row.trades+" 笔"],["交易胜率",row.win_rate]];
    $("navValue").textContent = row.latest_nav;
    $("gain").textContent = (parseFloat(row.cum_return) > 0 ? "+" : "") + row.cum_return;
    $("sample").textContent = dotted(row.start)+"  —  "+dotted(row.end);
    $("length").textContent = row.n_days+" 个交易日";
    $("metrics").innerHTML = values.map(([k,v]) => "<div><dt>"+k+"</dt><dd>" +
      escape(v).replace(/(%| 笔)$/, "<em>$1</em>")+"</dd></div>").join("");
    $("wins").style.setProperty("--pct",row.win_rate);
    $("summaryAsset").textContent = asset ? "ETF · 159531" : "中证 2000 指数";
    $("periodNote").textContent = "完整样本 · "+row.years+" 年";
    const parts = data.performance_components.filter(r => r.type === row.type).map(r =>
      [r.component.replace("单独",""),r.ann_return,r.cum_return,r.max_dd,r.sharpe,r.calmar,r.win_rate,r.trades,r.latest_nav]);
    const cells = entries => entries.map(v => "<td>"+escape(v)+"</td>").join("");
    $("performanceRows").innerHTML = parts.map(values => "<tr>"+cells(values)+"</tr>").join("");
    const keys = all(".comparison thead th").map(h => h.textContent);
    $("comparisonMobile").innerHTML = "<thead><tr>"+[keys[0],...parts.map(r => r[0])].map(k =>
      "<th>"+escape(k)+"</th>").join("")+"</tr></thead><tbody>"+keys.slice(1).map((label,i) =>
        "<tr>"+cells([label,...parts.map(row => row[i+1])])+"</tr>").join("")+"</tbody>";
    equity.set(data.series[asset]);
  }
  function renderTrades() {
    const rows = data.hybrid.trades.slice().reverse();
    const subset = rows.filter(t => filter === "全部" || t.strategy === filter);
    const pages = Math.max(1,Math.ceil(subset.length/pageSize));
    page = Math.max(0,Math.min(pages-1,page));
    const item = (t, compact) => {
      const cls = t.strategy === "间断腿" ? "gap" : t.strategy === "主策略" ? "main" : "handoff";
      const timing = value => value === "open" ? "开盘" : "收盘";
      const nums = compact ? [t.entry_date, t.exit_date] : [t.signal_date,
        t.entry_date+" "+timing(t.entry_timing),t.exit_date+" "+timing(t.exit_timing),t.entry_px.toFixed(2),t.exit_px.toFixed(2)];
      return '<tr><td><span class="chip '+cls+'">'+escape(cls === "handoff" ? "接续持仓" : t.strategy)+'</span></td>' +
        nums.map(v => "<td>"+escape(v)+"</td>").join("") +
        '<td class="'+(t.ret_pct>0 ? "positive" : t.ret_pct<0 ? "negative" : "")+'">'+signed(t.ret_pct)+'</td></tr>';
    };
    $("tradeRows").innerHTML = subset.slice(page*pageSize,(page+1)*pageSize).map(t => item(t,false)).join("") || '<tr><td colspan="7">暂无已平仓交易</td></tr>';
    $("transactionsMobile").innerHTML = subset.slice(page*pageSize,(page+1)*pageSize).map(t => {
      const side = k => escape(t[k+"_date"])+" "+(t[k+"_timing"] === "open" ? "开盘" : "收盘")+" · "+t[k+"_px"].toFixed(2);
      return '<details><summary><span>'+escape(t.entry_date)+'</span><span>'+escape(t.strategy)+'</span><b class="'+
        (t.ret_pct>=0 ? "positive" : "negative")+'">'+signed(t.ret_pct)+'</b></summary>'+
        '<dl>'+[["信号日",t.signal_date],["买入",side("entry")],["卖出",side("exit")]].map(([k,v]) =>
          '<div><dt>'+k+'</dt><dd>'+escape(v)+'</dd></div>').join("")+'</dl></details>';
    }).join("") || "暂无已平仓交易";
    $("recentRows").innerHTML = rows.slice(0,3).map(t => item(t,true)).join("");
    $("tradeKicker").textContent = "指数回测 · "+subset.length+" 笔";
    $("pageNo").textContent = (page+1)+" / "+pages;
    $("prev").disabled = page === 0;
    $("next").disabled = page+1 === pages;
  }

  function planSummary() {
    const p = observation?.plan;
    if (!data) return;
    const message = $("planSummary");
    const aligned = p && p.as_of === data.as_of && !observation.failed;
    const elapsed = p?.target_date && Date.now() >= Date.parse(p.target_date+"T15:00:00+08:00");
    const live = aligned && !elapsed && p.enabled && observation.active;
    message.classList.toggle("active",Boolean(live));
    message.classList.toggle("wait",!aligned || p.status === "blocked");
    message.textContent = !aligned ? "尾盘观察计划待更新" : p.status === "blocked" ? "尾盘观察计划待补齐" :
      live ? "尾盘快照已更新 · "+observation.action+"，查看详情" :
      elapsed ? shortDay(p.target_date)+" 观察时段已结束" :
      p.enabled ? shortDay(p.target_date)+" · 14:50 开始尾盘观察" :
      shortDay(p.target_date)+" · 未安排尾盘观察";
  }
  function renderSignal() {
    const d = data.decision;
    const state = d.action === "TRADE" ? "原始信号达标" :
      ["NO_TRADE","SKIP"].includes(d.action) ? "本期不参与" :
      d.reason === "awaiting_calendar" ? "等待交易日历" : d.reason === "insufficient_data" ? "等待数据补齐" :
      d.next_checkpoint ? "等待"+week(d.next_checkpoint)+"收盘确认" : "等待收盘确认";
    $("gapState").textContent = state;
    $("entry").textContent = shortDay(d.target_entry_date);
    $("exit").textContent = shortDay(d.target_exit_date);
    $("dailyReference").dataset.asOf = data.as_of;
    $("dailyReferenceTitle").textContent = "日线 "+d.date;
    $("statusGrid").innerHTML = [["原始信号",state],[d.signal_date ? "信号日" : "确认日",d.signal_date || d.next_checkpoint],
      ["休市前交易日",d.target_entry_date],["休市后交易日",d.target_exit_date]].map(([key,val]) =>
        "<div><span>"+key+"</span><strong>"+escape(val || "待确认")+"</strong></div>").join("");
    planSummary();
    window.dispatchEvent(new Event("dashboard-ready"));
    if (observation && observation.plan?.as_of !== data.as_of) window.dispatchEvent(new Event("refresh-observation"));
  }

  function render() {
    $("dashboard").hidden = false;
    $("method").disabled = false;
    $("loading").hidden = true;
    $("stamp").textContent = "生成于 "+data.generated_at.replace(" CST","")+"（北京时间）";
    $("universe").textContent = "使用 Tushare 收盘数据。中证 2000 指数从 "+data.performance[0].start+
      " 起回测，159531 ETF 从 "+data.performance[1].start+" 起回测。交易复盘展示指数的已完成交易。";
    $("methodText").innerHTML = data.backtest.notes.map(n => "<p>"+escape(n)+"</p>").join("");
    $("sources").innerHTML = data.source_metadata.map(r => "<div><dt>"+escape(names[r.key] || r.key)+"</dt><dd>"+escape(r.end)+"</dd></div>").join("");
    renderAsset(); renderSignal(); renderTrades();
    kline.setData(data.hybrid.candles, data.hybrid.trades);
    all("[data-range]").forEach(b => b.setAttribute("aria-pressed", String(b.dataset.range === "63")));
  }

  function freshness() {
    if (!data) return;
    const target = observation?.plan;
    const due = target?.as_of === data.as_of && target.target_date
      ? Date.now() > Date.parse(target.target_date+"T21:30:00+08:00")
      : Date.now() - Date.parse(data.as_of+"T21:30:00+08:00") > 86400000;
    $("asOf").classList.toggle("warn",Boolean(stale || due));
    $("asOf").textContent = (due ? "待更新 · 截至 " : "行情与回测截至 ")+data.as_of;
  }
  async function sync(manual=false) {
    if (busy) return;
    busy = true;
    lastCheck = Date.now();
    $("sync").setAttribute("aria-busy","true");
    if (manual) $("asOf").textContent = "正在检查更新…";
    try {
      const response = await fetch("data/dashboard.json", {cache:"no-store",signal:AbortSignal.timeout(20000)});
      if (!response.ok) throw new Error("读取失败");
      const next = await response.json();
      if (!next.as_of || next.as_of !== next.backtest?.as_of || next.hybrid?.eval_end !== next.as_of ||
        next.series?.length !== 2 || !next.series.every(s => s.daily?.at(-1)?.date === next.as_of) ||
        next.performance?.some(r => r.end !== next.as_of) || (data && next.as_of < data.as_of)) throw new Error("回测数据尚未同步");
      if (!data || data.generated_at !== next.generated_at || data.as_of !== next.as_of || manual) {
        data = next;
        render();
      }
      stale = false;
      $("error").hidden = true;
    } catch (e) {
      stale = true;
      $("error").hidden = false;
      $("loading").hidden = true;
      $("error").textContent = (data ? "未能确认新的回测，保留上次数据。" : "行情或回测暂时不可用。")+"请稍后点击右上角刷新。";
      if (!data) $("asOf").textContent = "数据读取失败";
      console.warn(e.message);
    } finally {
      busy = false;
      freshness();
      $("sync").setAttribute("aria-busy","false");
    }
  }

  function download() {
    const points = data.series[asset].daily;
    const head = "交易日,组合净值,日收益率(%),累计收益率(%),回撤(%)";
    let peak = 1;
    const records = points.map(({date,nav},i) => {
      peak = Math.max(peak,nav);
      return [date,nav.toFixed(8),((nav/(points[i-1]?.nav ?? 1)-1)*100).toFixed(6),
        ((nav-1)*100).toFixed(6),((nav/peak-1)*100).toFixed(6)].join(",");
    });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(new Blob(["\ufeff"+[head,...records].join("\r\n")],{type:"text/csv;charset=utf-8"}));
    a.download = (asset ? "159531" : "CSI2000")+"-组合日净值-"+data.as_of+".csv";
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  }

  document.querySelector(".waves").innerHTML = Array.from({length:32},(_,i) =>
    '<path d="M0 '+(110-i*.75)+' C120 '+(85-i*2)+' 130 '+(145-i*.3)+' 210 '+(72+i*1.2)+
      ' S310 '+(12+i*1.8)+' 370 '+(62+i*1.6)+'" stroke="#6086f0" opacity="'+(.44-i*.009)+'"/>').join("");
  $("method").onclick = () => { if (data) $("help").showModal(); };
  $("help").addEventListener("click", e => { const rect = $("help").getBoundingClientRect();
    if (e.target === $("help") && (e.clientX < rect.left || e.clientX > rect.right || e.clientY < rect.top || e.clientY > rect.bottom)) $("help").close(); });
  $("sync").onclick = () => { sync(true); window.dispatchEvent(new Event("refresh-observation")); };
  $("export").onclick = download;
  $("prev").onclick = () => { page--; renderTrades(); document.querySelector(".trade-list").scrollIntoView(); };
  $("next").onclick = () => { page++; renderTrades(); document.querySelector(".trade-list").scrollIntoView(); };
  buttons("asset", value => {asset=Number(value); renderAsset();});
  buttons("plot", value => {plot=value; equity.set(data.series[asset]);});
  buttons("zoom", value => {zoom=Number(value); equity.set(data.series[asset]);});
  buttons("range", value => kline.setRange(value));
  buttons("filter", value => {filter=value; page=0; renderTrades();});
  all('a[href^="#"]').forEach(link => link.addEventListener("click", event => {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (location.hash !== link.hash) history.pushState(null, "", link.hash);
    route();
  }));
  window.addEventListener("popstate", route);
  window.addEventListener("hashchange",route);
  window.addEventListener("observation", e => {
    observation = e.detail;
    planSummary(); freshness();
    if (data && observation.plan?.as_of > data.as_of && Date.now()-lastCheck > 30000) sync();
  });
  // An open tab checks for a new publication without triggering another model run.
  function check() {
    if (document.hidden) return;
    freshness();
    const t = new Date(Date.now()+8*3600000);
    const nightly = t.getUTCHours() >= 21 && t.getUTCHours() <= 22;
    if (Date.now()-lastCheck > (stale ? 60000 : nightly ? 300000 : 3600000)) sync();
  }
  document.addEventListener("visibilitychange", () => { if (!document.hidden && Date.now()-lastCheck>60000) sync(); });
  setInterval(check, 60000);
  route();
  sync();
})();
