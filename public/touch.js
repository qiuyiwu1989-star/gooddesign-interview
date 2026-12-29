// 仅从当前访谈中挑选短术语，排除整句、联系方式和未发送的草稿。
function interviewTerms() {
  const recent = [...$('subs').querySelectorAll('.say.u:not(.live),.say.d:not(.work)')]
    .slice(-6)
    .map((n) => n.textContent.slice(n.querySelector('small')?.textContent.length || 0))
    .reverse();
  const summary = ['n-need', 'n-fn', 'n-q'].map((id) => $(id).innerText).join('。');
  const text = [...recent, summary].join('。').slice(0, 2800);
  const terms = new Set();
  const glossary =
    '嵌装冰箱 量尺单 改柜 橱柜 嵌装 量尺 签收 安装工单 柜体 返工 换型 净宽 进深 排产 良率 模具 注塑机 锁模力 注塑 机加工 尺寸公差 公差 刀具 装配线 工装 夹具 质检 产线 伺服电机 变频器 压缩机 减速器 车规级 焊缝 钣金 工艺参数 成材率 传感器 液压泵 压裂泵 采摘机器人 割胶机器人 采收率 漏采率 末端执行器 机械臂 订单溯源 追溯 交付周期 供应链 交期 售后 复购率 客单价 物料清单 数字孪生 工业设计 智能制造 工业软件 人机交互 好设计馆 小好 RFID CAD CAM CNC MES ERP PLM BOM AGV'.split(
      ' ',
    );
  for (const w of glossary.filter((w) => text.includes(w)).sort((a, b) => text.indexOf(a) - text.indexOf(b)))
    terms.add(w);
  for (const w of text.match(/\b[A-Z]{2,7}[0-9]{0,3}\b/g) || []) terms.add(w);
  if (typeof Intl.Segmenter === 'function') {
    const words = [...new Intl.Segmenter('zh', { granularity: 'word' }).segment(text)];
    for (const { segment: w } of words) {
      if (
        /^[一-龥]{2,9}(?:器|机|泵|阀|仪|线|率|件|板|轴|模|管|胶|装置|设备|工艺|材料|系统|算法|方案|工序|工位|工单|电池|电机)$/.test(
          w,
        ) &&
        w.length <= 10
      )
        terms.add(w);
    }
  }
  return [...terms].slice(0, 18);
}
function contextFrame(ws) {
  ws.addEventListener(
    'open',
    () => {
      let terms = [];
      try {
        terms = interviewTerms();
      } catch {}
      if (ws.readyState === 1) ws.send(JSON.stringify({ type: 'context', terms }));
    },
    { once: true },
  );
}
// 小好 展示版前端（好设计馆托管，Claude 2026-11-18）
// 原则：屏幕上动的每一样东西都绑定后端真实事件（/api/chat 的过程流）；不显示模型原始推理与代码。
// 大屏触摸与原讲解员键盘模式共用访谈、识别和报告。
import './stream-polyfill.js';
import { inferProjectIndustry } from './industry-classification.js';

const $ = (id) => document.getElementById(id);
const esc = (v) =>
  String(v == null ? '' : v).replace(
    /[&<>"']/g,
    (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c],
  );
const SITE = 'https://haoshejiguan.com';
const reduce = matchMedia('(prefers-reduced-motion: reduce)').matches;
const S = {
  think: 0,
  thinkAll: 0,
  roundThink: 0,
  roundLabel: '',
  rounds: 0,
  calls: 0,
  live: 0,
  disp: 0,
  shown: -1,
  sessionId: null,
  busy: false,
  controller: null,
  tokens: 0,
  base: 0,
  t0: 0,
  speak: !window.interviewDemo,
  layout: 'auto',
  paused: false,
  idle: false,
  last: Date.now(),
  answerId: null,
  segments: [],
  turns: [],
};
const fmt = (n) => Math.round(n).toLocaleString('zh-CN');

const touch = true;
const root = document.body;
let follow = true,
  showNotes = false,
  frame = 0;
function touchLayout() {
  const vv = window.visualViewport;
  const zoom = vv && Math.abs(vv.scale - 1) > 0.02;
  if (zoom) return;
  const w = innerWidth,
    h = Math.round(vv?.height || innerHeight);
  const tall = h > w,
    full = tall ? w >= 600 && h >= 880 : w >= 760 && h >= 410;
  const focus =
    document.activeElement === $('q') && (h < 560 || (w < 850 && h < 780) || innerHeight - h > 130);
  root.style.setProperty('--view', h + 'px');
  root.style.setProperty('--offset', (vv?.offsetTop || 0) + 'px');
  root.classList.toggle('stack', tall || w < 760);
  root.classList.toggle('split', full);
  root.classList.toggle('notes', !full && showNotes);
  root.classList.toggle('typing-focus', focus);
  root.classList.toggle('short', h < 635);
  root.classList.toggle('pocket', w < 760 && h < 810);
  $('t-panel').textContent = showNotes
    ? root.classList.contains('pocket')
      ? '返回访谈'
      : '知识星图'
    : '本场资料';
}
function reflow() {
  cancelAnimationFrame(frame);
  frame = requestAnimationFrame(() => {
    applyLayout();
    if (follow) $('subs').scrollTop = $('subs').scrollHeight;
  });
}

function interviewUrl(id) {
  const url = new URL(location.pathname, location.origin);
  if (new URLSearchParams(location.search).get('touch') === '1') url.searchParams.set('touch', '1');
  if (id) url.searchParams.set('s', id);
  return url.pathname + url.search;
}

/* ================= 布局 ================= */
function applyLayout() {
  if (touch) {
    touchLayout();
    resize();
    return;
  }
  const w = innerWidth,
    h = innerHeight;
  const m = S.layout === 'auto' ? (w < 720 ? 'narrow' : h / w > 1.15 ? 'portrait' : 'landscape') : S.layout;
  document.body.classList.toggle('portrait', m === 'portrait');
  document.body.classList.toggle('narrow', m === 'narrow');
  $('k-layout').textContent = { auto: '自动', landscape: '横屏', portrait: '竖屏' }[S.layout];
  resize();
}
addEventListener('resize', () => {
  applyLayout();
  skySize();
  renderSrc();
});

/* ================= 背景星空（与好设计馆首页 gd-starfield 同参数） ================= */
const sky = $('sky'),
  sx = sky.getContext('2d');
let stars = [];
function skySize() {
  const d = Math.min(touch ? 1.25 : 2, devicePixelRatio || 1);
  sky.width = innerWidth * d;
  sky.height = innerHeight * d;
  sx.setTransform(d, 0, 0, d, 0, 0);
  stars = Array.from({ length: Math.round(Math.min(160, (innerWidth * innerHeight) / 9000)) }, () => ({
    x: Math.random() * innerWidth,
    y: Math.random() * innerHeight,
    r: Math.random() * 1.1 + 0.3,
    a: Math.random() * 0.55 + 0.25,
    ph: Math.random() * 6.28,
    sp: Math.random() * 0.8 + 0.3,
    vx: (Math.random() - 0.5) * 0.05,
    vy: -(Math.random() * 0.04 + 0.008),
    tint: Math.random() < 0.35 ? '199,208,254' : '255,255,255',
  }));
}
let lastSky = -100;
function skyDraw(t) {
  if (t - lastSky < 60) {
    requestAnimationFrame(skyDraw);
    return;
  }
  lastSky = t;
  sx.clearRect(0, 0, innerWidth, innerHeight);
  for (const s of stars) {
    if (!S.paused) {
      s.x += s.vx;
      s.y += s.vy;
      if (s.y < -2) {
        s.y = innerHeight + 2;
        s.x = Math.random() * innerWidth;
      }
    }
    const al = s.a * (0.55 + 0.45 * Math.sin((t / 1000) * s.sp + s.ph));
    sx.beginPath();
    sx.arc(s.x, s.y, s.r, 0, 6.29);
    sx.fillStyle = `rgba(${s.tint},${al.toFixed(3)})`;
    sx.fill();
  }
  requestAnimationFrame(skyDraw);
}

/* ================= 知识星图 ================= */
// 星图上所有动效都由真实事件驱动：
//   推理流（reasoning_delta）里真实出现的项目编号/名称、方法、行业 → “联想”点亮与联想连线；推理速度 → 中心神经环与思维探针
//   检索/读档/证据/评分 → 扫描、涟漪、迁移光束与知识包；每个事件同时“飞”向底部工作流水与右上计数
const PALETTE = [
  '#8cbaff',
  '#f3b386',
  '#6ed8c2',
  '#8edcfa',
  '#f1d49b',
  '#bfde9f',
  '#b9a7ff',
  '#e7a6bf',
  '#66b3cf',
  '#de9d8c',
  '#8493b8',
];
// 行业：以好设计馆展区（zones.json 快照）为准；没有展区的项目再用名称关键词判断，仍判断不了的标“未分类”
const KW2G = {
  医疗器械: '医疗健康',
  航空航天: '航空航天',
  汽车零部件: '交通海工',
  交通运输: '交通海工',
  家用电器: '家居消费',
  新能源: '能源环保',
  消费电子: '家居消费',
  公共卫生: '城市文教',
  环境治理: '能源环保',
  环保与环卫: '能源环保',
  家居用品: '家居消费',
  金属加工: '智能制造',
  工业装备: '智能制造',
  农业装备: '农业装备',
  食品加工: '智能制造',
  纺织服装: '家居消费',
};
const cv = $('cv'),
  cx = cv.getContext('2d'),
  fxc = $('fx'),
  fx = fxc.getContext('2d');
let W = 0,
  H = 0,
  CX = 0,
  CY = 0,
  R = 0,
  SC = 1;
const nodes = [],
  byId = new Map(),
  methods = [],
  methodById = new Map();
let BUCKETS = [],
  COLOR = {},
  SPAN = {},
  CENTER = '企业需求';
const cursors = {},
  beams = new Map(),
  flashes = [],
  particles = [],
  links = [],
  rings = [],
  sparks = [],
  probes = [],
  flyers = [];
const heat = {},
  knownB = {};
const rateWin = [];
let thinking = 0,
  thinkingUntil = 0,
  rate = 0,
  focusB = null,
  scan = null,
  absorbed = 0,
  writing = false;
function resize() {
  const d = Math.min(devicePixelRatio || 1, touch ? 1.25 : 2),
    r = cv.getBoundingClientRect();
  W = r.width;
  H = r.height;
  cv.width = W * d;
  cv.height = H * d;
  cx.setTransform(d, 0, 0, d, 0, 0);
  fxc.width = innerWidth * d;
  fxc.height = innerHeight * d;
  fx.setTransform(d, 0, 0, d, 0, 0);
  CX = W / 2;
  CY = H * (W < 540 || H < 500 ? 0.5 : 0.48);
  R = Math.min(W, H) * (W < 520 ? 0.335 : 0.36);
  SC = Math.max(1, R / 220);
  layout();
}
const rnd = (s) => {
  const x = Math.sin(s) * 10000;
  return x - Math.floor(x);
};
function layout() {
  if (!nodes.length) return;
  const counts = {};
  nodes.forEach((n) => (counts[n.b] = (counts[n.b] || 0) + 1));
  let a0 = -Math.PI / 2;
  const seen = {};
  for (const b of BUCKETS) {
    SPAN[b] = [a0, a0 + (2 * Math.PI * (counts[b] || 0)) / nodes.length];
    a0 = SPAN[b][1];
  }
  // 2.5D：项目分布在一个倾斜、缓慢自转的知识球上；经度 = 行业扇区，纬度与半径随机铺开
  nodes.forEach((n) => {
    const k = (seen[n.b] = (seen[n.b] || 0) + 1),
      [s0, s1] = SPAN[n.b];
    n.lon = s0 + ((s1 - s0) * (k - 0.5)) / counts[n.b];
    n.lat = (rnd(n.i * 3.1) * 2 - 1) * 1.05;
    n.r3 = 0.8 + 0.2 * rnd(n.i * 7.3);
  });
  methods.forEach((m, i) => {
    m.lon = (2 * Math.PI * i) / methods.length;
    m.lat = 0;
    m.r3 = 0.36;
  });
  project3();
}
// 投影：偏航角 ROT 自转，俯仰 PITCH 固定，透视
let ROT = 0,
  ROTV = 0;
const PITCH = 0.42;
function p3(lon, lat, r) {
  const rr = r * R,
    cl = Math.cos(lat),
    x0 = rr * cl * Math.cos(lon + ROT),
    z0 = rr * cl * Math.sin(lon + ROT),
    y0 = -rr * Math.sin(lat);
  const y1 = y0 * Math.cos(PITCH) - z0 * Math.sin(PITCH),
    z1 = y0 * Math.sin(PITCH) + z0 * Math.cos(PITCH),
    f = 3.2 / (3.2 - z1 / R);
  return { x: CX + x0 * f, y: CY + y1 * f, dz: Math.max(0, Math.min(1, (z1 / rr + 1) / 2)), f };
}
function project3() {
  for (const n of nodes) {
    const q = p3(n.lon, n.lat, n.r3);
    n.x = q.x;
    n.y = q.y;
    n.dz = q.dz;
    n.f = q.f;
  }
  for (const m of methods) {
    const q = p3(m.lon - ROT * 2.6, 0, 0.36);
    m.x = q.x;
    m.y = q.y;
    m.dz = q.dz;
    m.f = q.f;
  }
}
function spin(dt) {
  if (reduce || S.paused || !nodes.length) return;
  let target = null;
  if (focusB && SPAN[focusB] && (heat[focusB] || 0) > 0.25) {
    const mid = (SPAN[focusB][0] + SPAN[focusB][1]) / 2;
    target = Math.PI / 2 - mid;
  }
  if (target !== null) {
    let d = ((((target - ROT) % 6.2832) + 9.4248) % 6.2832) - 3.1416;
    ROTV += (d * 0.0016 - ROTV) * 0.08;
  } else ROTV += (0.00006 - ROTV) * 0.02;
  ROT += ROTV * dt;
}
// 推理流里可识别的“知识点”：项目编号与名称（及名称中的长片段）、方法编号与名称、行业名
let KEYS = [];
function buildKeys() {
  KEYS = [];
  for (const n of nodes) {
    KEYS.push([n.id, n]);
    KEYS.push([n.name, n]);
    for (const seg of n.name.split(/[“”"'‘’·、，,（）()：:\s—]+/))
      if (seg.length >= 6 && seg !== n.name) KEYS.push([seg, n]);
  }
  for (const m of methods) {
    KEYS.push([m.id, m]);
    if (m.name.length >= 3) KEYS.push([m.name, m]);
  }
  for (const b of BUCKETS) if (b !== '未分类') KEYS.push([b, b]);
  KEYS.sort((x, y) => y[0].length - x[0].length);
}
async function loadCatalog() {
  try {
    const d = await fetch('api/catalog').then((r) => r.json()),
      zones = { map: {} };
    const raw = d.projects.map((p, i) => {
      const z = zones.map?.[p.id];
      const g = z?.g && z.g !== '待分类' ? z.g : KW2G[inferProjectIndustry(p).name] || '未分类';
      return {
        id: p.id,
        name: p.name,
        year: p.year,
        award: p.award,
        booth: z?.booth || '',
        i,
        b: g,
        lit: 0,
        known: 0,
        tw: rnd(i + 1) * 6.28,
      };
    });
    const count = {};
    raw.forEach((n) => (count[n.b] = (count[n.b] || 0) + 1));
    BUCKETS = Object.entries(count)
      .filter(([b]) => b !== '未分类')
      .sort((a, b) => b[1] - a[1])
      .map(([b]) => b);
    if (count['未分类']) BUCKETS.push('未分类');
    BUCKETS.forEach((b, i) => (COLOR[b] = b === '未分类' ? '#7C8DB5' : PALETTE[i % 10]));
    raw.forEach((n) => {
      nodes.push(n);
      byId.set(n.id, n);
    });
    d.methods.forEach((m, i) => {
      const o = {
        id: m.id,
        rid: m.rid,
        name: m.name,
        cat: m.category,
        i,
        lit: 0,
        known: 0,
        tw: rnd(i + 99) * 6.28,
        isM: true,
      };
      methods.push(o);
      methodById.set(m.id, o);
    });
    $('legend').replaceChildren(
      ...BUCKETS.map((b) => {
        const s = document.createElement('span');
        s.style.setProperty('--c', COLOR[b]);
        s.textContent = `${b} ${count[b]}`;
        return s;
      }),
    );

    $('phaseSub').textContent = '选择节点查看项目或方法';
    layout();
    buildKeys();
  } catch (e) {
    $('phaseSub').textContent = '请检查 .env 的项目库授权和网络连接';
  }
}
const colOf = (o) => (o?.isM ? '#B9A3FF' : COLOR[o?.b] || '#C7D0FE');
const labelOf = (o) => (o.isM ? `${o.rid} ${o.name}` : o.name);
const linkOf = (o) =>
  o.isM
    ? `/methods/methods/${encodeURIComponent(o.rid)}.html`
    : `/dossier/?project=${encodeURIComponent(o.id)}`;
const srcLabel = (o) =>
  o.isM ? `创新方法库 ${o.rid}《${o.name}》` : `${o.year ? o.year + ' 年' : ''}${o.award || ''}《${o.name}》`;
const short = (t, n = 14) => (t.length > n ? t.slice(0, n) + '…' : t);
function vp(x, y) {
  const r = cv.getBoundingClientRect();
  return { x: r.left + x, y: r.top + y };
}
function cursor(key, label, color) {
  if (!cursors[key]) cursors[key] = { label, color, x: CX, y: CY, tx: CX, ty: CY, text: '', on: true };
  const c = cursors[key];
  c.on = true;
  c.label = label;
  return c;
}
function moveTo(key, label, color, target, text) {
  if (!target) return;
  const c = cursor(key, label, color);
  c.tx = target.x;
  c.ty = target.y;
  c.text = text || '';
  c.target = target;
  c.arrived = false;
}
function flash(n, ms = 1600, tag) {
  if (!n) return;
  flashes.push({ n, t: 0, life: ms, tag });
  n.lit = 1;
  n.known = Math.max(n.known, 0.5);
}
function ring(x, y, col, size = 1, life = 1400) {
  if (reduce) return;
  rings.push({ x, y, col, size, t: 0, life });
  if (rings.length > 60) rings.shift();
}
function beam(n, strength, label) {
  if (!n) return;
  beams.set(n.id, {
    from: n,
    strength: Math.max(0.05, Math.min(1, strength)),
    label,
    p: beams.get(n.id)?.p || 0,
    done: beams.get(n.id)?.done,
  });
}
// 飞向页面元素的光点（底部流水、右上计数、右栏报告）
function fly(from, el, col, small) {
  if (!el || reduce || !from) return;
  if (flyers.length > 48) flyers.shift();
  flyers.push({
    x0: from.x,
    y0: from.y,
    el,
    col,
    t: 0,
    life: small ? 700 + Math.random() * 300 : 950 + Math.random() * 300,
    small,
    trail: [],
  });
}
function flyNode(o, el, small) {
  if (o && o.x !== undefined) fly(vp(o.x, o.y), el, colOf(o), small);
}
function flyCenter(el, col = '#C7D0FE', small) {
  fly(vp(CX, CY), el, col, small);
}
function metEl(id) {
  return $(id)?.parentElement;
}
function addLink(a, b) {
  if (!a || !b || a === b) return;
  links.push({ a, b, t: 0 });
  if (links.length > 140) links.shift();
}
function roundRect(x, y, w, h, r) {
  cx.beginPath();
  cx.moveTo(x + r, y);
  cx.arcTo(x + w, y, x + w, y + h, r);
  cx.arcTo(x + w, y + h, x, y + h, r);
  cx.arcTo(x, y + h, x, y, r);
  cx.arcTo(x, y, x + w, y, r);
  cx.closePath();
}
const qb = (u, a, m, b) => (1 - u) * (1 - u) * a + 2 * (1 - u) * u * m + u * u * b;
let lastFrame = performance.now();
// Cache the sphere behind the live graph. Projected points and hit tests still use p3.
let sphere;
function drawGlobe() {
  if (R < 1) return;
  if (!sphere) {
    const pad = 1.36,
      res = 1100;
    sphere = document.createElement('canvas');
    sphere.width = sphere.height = res;
    const c = sphere.getContext('2d'),
      u = res / (pad * 2);
    c.translate(res / 2, res / 2);
    c.scale(u, u);
    function ring(r, col, lw = 0.002) {
      c.strokeStyle = col;
      c.lineWidth = lw;
      c.beginPath();
      c.arc(0, 0, r, 0, Math.PI * 2);
      c.stroke();
    }
    function wash(x, y, r, stops) {
      const g = c.createRadialGradient(x, y, 0, x, y, r);
      stops.forEach(([a, b]) => g.addColorStop(a, b));
      c.fillStyle = g;
      c.fillRect(-pad, -pad, 2 * pad, 2 * pad);
    }
    wash(0, 0, 1.35, [
      [0, '#13244500'],
      [0.77, '#498df140'],
      [0.835, '#365ec51c'],
      [1, '#13244500'],
    ]);
    c.save();
    c.beginPath();
    c.arc(0, 0, 1.045, 0, Math.PI * 2);
    c.clip();
    wash(-0.53, -0.82, 1.98, [
      [0, '#375887'],
      [0.25, '#1b3561'],
      [0.55, '#10213f'],
      [0.91, '#080e20'],
      [1, '#1c3351'],
    ]);
    wash(0, 0, 1.05, [
      [0, '#090e2100'],
      [0.8, '#16264813'],
      [0.94, '#4581ec22'],
      [1, '#83cdff60'],
    ]);
    c.restore();
    ring(1.045, '#91b9ff58', 0.003);
    c.beginPath();
    c.arc(0, 0, 1.045, 3.32, 5.11);
    c.lineWidth = 0.004;
    c.strokeStyle = '#b8e2ffb0';
    c.stroke();
    for (let i = 0; i < 144; i++) {
      c.rotate(Math.PI / 72);
      c.beginPath();
      c.moveTo(1.096, 0);
      c.lineTo(i % 12 ? 1.104 : 1.13, 0);
      c.lineWidth = 0.003;
      c.strokeStyle = i % 12 ? '#9cb5ec4d' : '#b7c9faad';
      c.stroke();
    }
  }
  const r = R * 1.36;
  cx.drawImage(sphere, CX - r, CY - r, r * 2, r * 2);
}

function draw(now) {
  if (touch && (now - lastFrame < 31 || document.body.classList.contains('typing-focus'))) {
    requestAnimationFrame(draw);
    return;
  }
  const dt = S.paused ? 0 : Math.min(64, now - lastFrame);
  lastFrame = now;
  const t = now / 1000;
  // 推理速度（字/秒）：真实推理流的到达速度
  while (rateWin.length && now - rateWin[0][0] > 2000) rateWin.shift();
  rate = rateWin.reduce((a, x) => a + x[1], 0) / 2;
  const th = 1 - Math.exp(-rate / 70);
  spin(dt);
  project3();
  cx.clearRect(0, 0, W, H);
  if (nodes.length) drawGlobe();
  if (nodes.length) {
    // 球面经纬线（淡）：行业扇区边界是经线，加两条纬线，给出立体感
    cx.lineWidth = 1;
    for (const b of BUCKETS) {
      const s0 = SPAN[b]?.[0];
      if (s0 === undefined) continue;
      cx.beginPath();
      for (let i = 0; i <= 24; i++) {
        const q = p3(s0, -1.3 + (2.6 * i) / 24, 1.02);
        i ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y);
      }
      cx.strokeStyle = 'rgba(199,208,254,.07)';
      cx.stroke();
    }
    for (const lat of [-0.65, 0.65]) {
      cx.beginPath();
      for (let i = 0; i <= 72; i++) {
        const q = p3((i / 72) * 6.2832, lat, 1.02);
        i ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y);
      }
      cx.strokeStyle = 'rgba(199,208,254,.06)';
      cx.stroke();
    }
    // 行业星云：亮度 = 该行业已被读到/联想到的程度 + 刚被推理提到的热度
    cx.globalCompositeOperation = 'lighter';
    for (const b of BUCKETS) {
      const s = SPAN[b];
      if (!s) continue;
      const m = (s[0] + s[1]) / 2,
        span = s[1] - s[0];
      heat[b] = Math.max(0, (heat[b] || 0) - dt / 3500);
      const k = 0.035 + Math.min(0.16, (knownB[b] || 0) * 0.025) + heat[b] * 0.22;
      if (k < 0.04) continue;
      const q = p3(m, 0, 0.86),
        gx = q.x,
        gy = q.y,
        gr = R * (0.22 + span * 0.32) * q.f,
        kk = k * (0.35 + 0.65 * q.dz);
      const g = cx.createRadialGradient(gx, gy, 0, gx, gy, gr);
      g.addColorStop(
        0,
        COLOR[b] +
          Math.round(Math.min(1, kk) * 255)
            .toString(16)
            .padStart(2, '0'),
      );
      g.addColorStop(1, COLOR[b] + '00');
      cx.fillStyle = g;
      cx.beginPath();
      cx.arc(gx, gy, gr, 0, 6.29);
      cx.fill();
    }
    cx.globalCompositeOperation = 'source-over';
    cx.lineWidth = 2 * SC;
    for (const b of BUCKETS) {
      const s = SPAN[b];
      if (!s || s[1] - s[0] < 0.02) continue;
      cx.strokeStyle = COLOR[b];
      cx.lineWidth = (1 + 2 * (heat[b] || 0)) * SC;
      cx.lineCap = 'round';
      const steps = Math.max(4, Math.ceil((s[1] - s[0]) * 20));
      for (let i = 0; i < steps; i++) {
        const a0 = s[0] + 0.01 + ((s[1] - s[0] - 0.02) * i) / steps,
          a1 = s[0] + 0.01 + ((s[1] - s[0] - 0.02) * (i + 1)) / steps,
          q0 = p3(a0, 0, 1.03),
          q1 = p3(a1, 0, 1.03);
        cx.globalAlpha = (0.18 + 0.72 * q0.dz) * (0.75 + 0.25 * (heat[b] || 0));
        cx.beginPath();
        cx.moveTo(q0.x, q0.y);
        cx.lineTo(q1.x, q1.y);
        cx.stroke();
      }
      if (s[1] - s[0] < 0.3) continue; // 小行业只在图例里显示名字，避免重叠
      const m = (s[0] + s[1]) / 2,
        q = p3(m, 0, 1.12);
      if (q.dz < 0.45) continue;
      cx.globalAlpha = Math.min(1, (q.dz - 0.37) * 4);
      cx.fillStyle = COLOR[b];
      cx.font = `600 ${Math.max(12, R / 20)}px system-ui`;
      cx.textAlign = q.x > CX + R * 0.2 ? 'left' : q.x < CX - R * 0.2 ? 'right' : 'center';
      const width = cx.measureText(b).width;
      const offset = cx.textAlign === 'left' ? 0 : cx.textAlign === 'center' ? width / 2 : width;
      cx.save();
      cx.shadowColor = '#060b17';
      cx.shadowBlur = 5;
      cx.fillText(b, Math.min(W - 9 - width + offset, Math.max(9 + offset, q.x)), q.y + 4);
      cx.restore();
    }
    cx.lineCap = 'butt';
    cx.textAlign = 'left';
    cx.globalAlpha = 1;
    // 检索扫描：仅在真实检索调用进行中出现，扫过的项目微亮
    if (scan && !reduce) {
      const sl = (((now - scan.t0) / 1000) * 2.2) % 6.2832;
      for (let w = 0; w < 6; w++) {
        const lon = sl - w * 0.05;
        cx.beginPath();
        for (let i = 0; i <= 28; i++) {
          const q = p3(lon, -1.35 + (2.7 * i) / 28, 1.04);
          i ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y);
        }
        cx.strokeStyle = `rgba(199,208,254,${0.5 - w * 0.08})`;
        cx.lineWidth = w ? 1 : 1.6;
        cx.stroke();
      }
      for (const n of nodes) {
        const d = (((sl - n.lon) % 6.2832) + 6.2832) % 6.2832;
        if (d < 0.09) n.lit = Math.max(n.lit, 0.5);
      }
    }
    cx.beginPath();
    for (let i = 0; i <= 64; i++) {
      const q = p3((i / 64) * 6.2832, 0, 0.36);
      i ? cx.lineTo(q.x, q.y) : cx.moveTo(q.x, q.y);
    }
    cx.strokeStyle = 'rgba(185,163,255,.28)';
    cx.lineWidth = 1;
    cx.stroke();
    cx.lineWidth = 0.5;
    for (const n of nodes)
      if (n.known > 0.3) {
        cx.strokeStyle = `rgba(169,173,255,${0.04 + n.known * 0.07})`;
        cx.beginPath();
        cx.moveTo(n.x, n.y);
        cx.lineTo(CX, CY);
        cx.stroke();
      }
    // 联想连线：同一段推理里先后想到的两个知识点连起来，留下这场访谈的“思路星座”
    for (const l of links) {
      l.t += dt;
      const fresh = Math.max(0, 1 - l.t / 3500),
        a = l.a,
        b = l.b;
      const mx = (a.x + b.x) / 2 + (CX - (a.x + b.x) / 2) * 0.25,
        my = (a.y + b.y) / 2 + (CY - (a.y + b.y) / 2) * 0.25;
      cx.strokeStyle = fresh > 0.02 ? '#ECEEFF' : colOf(a);
      cx.globalAlpha = 0.14 + fresh * 0.6;
      cx.lineWidth = (0.7 + fresh * 1.6) * SC * 0.8;
      cx.beginPath();
      cx.moveTo(a.x, a.y);
      cx.quadraticCurveTo(mx, my, b.x, b.y);
      cx.stroke();
      if (fresh > 0) {
        const u = Math.min(1, l.t / 900);
        cx.globalAlpha = fresh;
        cx.fillStyle = '#fff';
        cx.beginPath();
        cx.arc(qb(u, a.x, mx, b.x), qb(u, a.y, my, b.y), 2.2 * SC, 0, 6.29);
        cx.fill();
      }
    }
    cx.globalAlpha = 1;
    for (const b of BUCKETS) knownB[b] = 0;
    const order = nodes.slice().sort((a, b) => a.dz - b.dz);
    for (const n of order) {
      const tw = 0.5 + 0.5 * Math.sin(t * 1.6 + n.tw);
      if (n.known > 0.3) knownB[n.b]++;
      const dep = 0.25 + 0.75 * n.dz;
      cx.fillStyle = COLOR[n.b];
      cx.globalAlpha = Math.min(1, (0.64 + 0.25 * tw) * dep + n.known * 0.4 + n.lit);
      const s = SC * (1.5 + n.lit * 3 + n.known * 1.2) * (0.55 + 0.6 * n.dz) * (n.f || 1);
      cx.beginPath();
      cx.arc(n.x, n.y, s, 0, 6.29);
      cx.fill();
      if (n.lit > 0.05) {
        cx.globalAlpha = n.lit * 0.35;
        cx.beginPath();
        cx.arc(n.x, n.y, s * 4, 0, 6.29);
        cx.fill();
      }
      if (n.known >= 1) {
        cx.globalAlpha = 0.55 + 0.3 * tw;
        cx.strokeStyle = COLOR[n.b];
        cx.lineWidth = 1;
        cx.beginPath();
        cx.arc(n.x, n.y, s * 2.1, 0, 6.29);
        cx.stroke();
      }
      if (n.noscore) {
        cx.globalAlpha = 0.7;
        cx.strokeStyle = 'rgba(236,238,255,.5)';
        cx.setLineDash([2, 3]);
        cx.beginPath();
        cx.arc(n.x, n.y, s * 2.8, 0, 6.29);
        cx.stroke();
        cx.setLineDash([]);
      }
      n.lit = Math.max(0, n.lit - dt / 1800);
    }
    // 方法内环；比对过的方法以流动虚线接入中心（方法迁移）
    cx.setLineDash([3 * SC, 5 * SC]);
    cx.lineDashOffset = -t * 24;
    for (const m of methods)
      if (m.known > 0.5) {
        cx.strokeStyle = '#B9A3FF';
        cx.globalAlpha = 0.35 + 0.3 * m.lit;
        cx.lineWidth = 1.2;
        cx.beginPath();
        cx.moveTo(m.x, m.y);
        cx.lineTo(CX, CY);
        cx.stroke();
      }
    cx.setLineDash([]);
    cx.lineDashOffset = 0;
    for (const m of methods) {
      const tw = 0.5 + 0.5 * Math.sin(t * 1.2 + m.tw);
      cx.globalAlpha = Math.min(1, 0.15 + 0.15 * tw + m.known * 0.7 + m.lit);
      cx.fillStyle = '#B9A3FF';
      cx.beginPath();
      cx.arc(m.x, m.y, SC * (1.6 + m.lit * 3 + m.known * 1.5), 0, 6.29);
      cx.fill();
      m.lit = Math.max(0, m.lit - dt / 1800);
      if (m.known > 0.5) {
        cx.globalAlpha = 0.9;
        cx.fillStyle = '#B9A3FF';
        cx.font = `${Math.max(10, R / 30)}px system-ui`;
        cx.fillText(`${m.rid} ${m.name}`.slice(0, 16), m.x + 6, m.y - 6);
      }
    }
    cx.globalAlpha = 1;
  }
  // 迁移光束：只画已评分的关联；粗细与亮度按分值；满格后知识包沿光束流入中心
  for (const b of beams.values()) {
    b.p = Math.min(1, b.p + dt / 1600);
    const f = b.from,
      mx = (f.x + CX) / 2 + (CY - f.y) * 0.18,
      my = (f.y + CY) / 2 + (f.x - CX) * 0.18;
    const col = colOf(f);
    if (b.p >= 1 && !b.done) {
      b.done = true;
      absorbed += b.strength;
      ring(CX, CY, col, 1.4, 1600);
      ring(f.x, f.y, col, 0.8);
    }
    cx.strokeStyle = col;
    cx.globalAlpha = 0.2 + 0.45 * b.strength;
    cx.lineWidth = 0.8 + b.strength * 4 * SC;
    cx.beginPath();
    cx.moveTo(f.x, f.y);
    for (let k = 1; k <= 30 * b.p; k++) {
      const u = k / 30;
      cx.lineTo(qb(u, f.x, mx, CX), qb(u, f.y, my, CY));
    }
    cx.stroke();
    cx.strokeStyle = '#fff';
    cx.globalAlpha = 0.25 * b.strength;
    cx.lineWidth = 0.8;
    cx.stroke();
    if (b.p >= 1) {
      const n = 2 + Math.round(b.strength * 4);
      for (let k = 0; k < n; k++) {
        const u0 = (t * 0.4 + k / n + f.i * 0.013) % 1;
        for (let j = 0; j < 4; j++) {
          const u = Math.max(0, u0 - j * 0.018);
          cx.globalAlpha = (1 - j / 4) * (0.5 + 0.5 * b.strength);
          cx.fillStyle = j ? col : '#fff';
          cx.beginPath();
          cx.arc(qb(u, f.x, mx, CX), qb(u, f.y, my, CY), (1.4 + b.strength * 1.6) * (1 - j * 0.18), 0, 6.29);
          cx.fill();
        }
      }
      if (b.label) {
        cx.globalAlpha = 0.95;
        cx.fillStyle = col;
        cx.font = `${Math.max(10, R / 26)}px system-ui`;
        cx.fillText(b.label, mx + 6, my);
      }
    }
  }
  cx.globalAlpha = 1;
  // 中心：神经环随真实推理速度起伏；思维探针朝推理正提到的行业方向伸出
  if (performance.now() > thinkingUntil) thinking = Math.max(0, thinking - dt / 2500);
  if (thinking > 0 && !S.paused && particles.length < 90 * thinking)
    particles.push({
      a: Math.random() * 6.29,
      r: R * (0.05 + Math.random() * 0.24),
      v: (0.4 + Math.random()) * (Math.random() < 0.5 ? -1 : 1),
      life: 1,
    });
  for (const p of particles) {
    p.a += (p.v * (1 + th * 2) * dt) / 1000;
    p.life -= dt / 4000;
    cx.globalAlpha = Math.max(0, p.life) * 0.8;
    cx.fillStyle = '#B9A3FF';
    cx.beginPath();
    cx.arc(CX + Math.cos(p.a) * p.r, CY + Math.sin(p.a) * p.r, 1.3 * SC, 0, 6.29);
    cx.fill();
  }
  for (let i = particles.length - 1; i >= 0; i--) if (particles[i].life <= 0) particles.splice(i, 1);
  if (thinking > 0.02 && !reduce) {
    for (let k = 0; k < 3; k++) {
      const base = R * (0.16 + k * 0.045),
        amp = R * (0.006 + 0.02 * th) * (1 - k * 0.25);
      cx.strokeStyle = k === 1 ? '#C7D0FE' : '#B9A3FF';
      cx.globalAlpha = (0.18 + 0.45 * th) * thinking * (1 - k * 0.25);
      cx.lineWidth = 1.1;
      cx.beginPath();
      for (let i = 0; i <= 120; i++) {
        const a = (i / 120) * 6.2832;
        const r =
          base +
          amp * Math.sin(a * (6 + k * 3) + t * (2.4 + k)) +
          amp * 0.6 * Math.sin(a * (11 + k) - t * 3.7);
        i
          ? cx.lineTo(CX + Math.cos(a) * r, CY + Math.sin(a) * r)
          : cx.moveTo(CX + Math.cos(a) * r, CY + Math.sin(a) * r);
      }
      cx.closePath();
      cx.stroke();
    }
  }
  for (const p of probes) {
    p.t += dt;
    const u = Math.min(1, p.t / p.life),
      r0 = R * 0.12,
      r1 = p.len,
      r = r0 + (r1 - r0) * u,
      r2 = Math.max(r0, r - R * 0.07);
    cx.strokeStyle = p.col;
    cx.globalAlpha = (1 - u) * 0.8;
    cx.lineWidth = 1.2;
    cx.beginPath();
    cx.moveTo(CX + Math.cos(p.a) * r2, CY + Math.sin(p.a) * r2);
    cx.lineTo(CX + Math.cos(p.a) * r, CY + Math.sin(p.a) * r);
    cx.stroke();
  }
  for (let i = probes.length - 1; i >= 0; i--) if (probes[i].t > probes[i].life) probes.splice(i, 1);
  // 联想火花：从中心沿弧线射向被想到的知识点
  for (const s of sparks) {
    s.t += dt;
    const u = Math.min(1, s.t / 650),
      o = s.to,
      mx = (CX + o.x) / 2 - (o.y - CY) * 0.2,
      my = (CY + o.y) / 2 + (o.x - CX) * 0.2;
    for (let j = 0; j < 5; j++) {
      const v = Math.max(0, u - j * 0.05);
      cx.globalAlpha = (1 - j / 5) * (1 - Math.max(0, u - 0.85) / 0.15);
      cx.fillStyle = j ? s.col : '#fff';
      cx.beginPath();
      cx.arc(qb(v, CX, mx, o.x), qb(v, CY, my, o.y), (2.2 - j * 0.3) * SC, 0, 6.29);
      cx.fill();
    }
    if (u >= 1 && !s.hit) {
      s.hit = true;
      ring(o.x, o.y, s.col, 0.7, 1000);
    }
  }
  for (let i = sparks.length - 1; i >= 0; i--) if (sparks[i].t > 700) sparks.splice(i, 1);
  for (const g of rings) {
    g.t += dt;
    const u = g.t / g.life;
    cx.strokeStyle = g.col;
    cx.globalAlpha = Math.max(0, 1 - u) * 0.8;
    cx.lineWidth = 1.4 * (1 - u) + 0.4;
    cx.beginPath();
    cx.arc(g.x, g.y, (4 + u * R * 0.16 * g.size) * SC * 0.8, 0, 6.29);
    cx.stroke();
  }
  for (let i = rings.length - 1; i >= 0; i--) if (rings[i].t > rings[i].life) rings.splice(i, 1);
  cx.globalAlpha = 1;
  const pulse = 0.5 + 0.5 * Math.sin(t * (2.2 + th * 4)),
    grow = 1 + 0.9 * Math.min(1, absorbed / 3.5 + M.read.size * 0.04);
  const cg = cx.createRadialGradient(CX, CY, 0, CX, CY, R * (0.1 + 0.02 * pulse) * grow);
  cg.addColorStop(0, 'rgba(199,208,254,.32)');
  cg.addColorStop(1, 'rgba(123,128,255,0)');
  cx.fillStyle = cg;
  cx.beginPath();
  cx.arc(CX, CY, R * (0.1 + 0.02 * pulse) * grow, 0, 6.29);
  cx.fill();
  cx.fillStyle = '#A9ADFF';
  cx.beginPath();
  cx.arc(CX, CY, R * 0.035 * grow, 0, 6.29);
  cx.fill();
  cx.fillStyle = '#fff';
  cx.globalAlpha = 0.5 + 0.5 * th;
  cx.beginPath();
  cx.arc(CX, CY, R * 0.014 * grow, 0, 6.29);
  cx.fill();
  cx.globalAlpha = 1;
  cx.fillStyle = '#ECEEFF';
  cx.font = `600 ${Math.max(13, R / 17)}px system-ui`;
  cx.textAlign = 'center';
  cx.fillText(
    R < 140 || CENTER.length >= 14 ? '企业需求' : CENTER,
    CX,
    CY + R * 0.12 * Math.max(1, grow * 0.8),
  );
  const ev = [...M.ev.values()].reduce((a, b) => a + b, 0);
  if (M.read.size || beams.size) {
    cx.fillStyle = 'rgba(236,238,255,.6)';
    cx.font = `${Math.max(10, R / 32)}px system-ui`;
    cx.fillText(
      `已读 ${M.read.size} 份档案 · ${ev} 条证据 · ${beams.size} 条迁移`,
      CX,
      CY + R * 0.12 * Math.max(1, grow * 0.8) + Math.max(14, R / 18),
    );
  }
  cx.textAlign = 'left';
  for (const f of flashes) {
    f.t += dt;
    if (S.idle || (R < 130 && !f.tag)) continue; // 待机时只亮点不出字，避免和待机提示叠在一起
    cx.globalAlpha = Math.max(0, 1 - f.t / f.life);
    cx.font = `${Math.max(10, R / 28)}px system-ui`;
    const nm = short(labelOf(f.n));
    if (f.tag) {
      cx.fillStyle = colOf(f.n);
      cx.fillText(f.tag, f.n.x + 6, f.n.y - 6 - Math.max(12, R / 24));
    }
    cx.fillStyle = '#fff';
    cx.fillText(nm, f.n.x + 6, f.n.y - 6);
  }
  for (let i = flashes.length - 1; i >= 0; i--) if (flashes[i].t > flashes[i].life) flashes.splice(i, 1);
  cx.globalAlpha = 1;
  for (const c of Object.values(cursors)) {
    if (!c.on) continue;
    if (c.target) {
      c.tx = c.target.x;
      c.ty = c.target.y;
    } // 目标在球上转动，光标跟着走
    const k = 1 - Math.pow(0.001, dt / 1000);
    c.x += (c.tx - c.x) * k * 2.2;
    c.y += (c.ty - c.y) * k * 2.2;
    if (!c.arrived && c.target && Math.hypot(c.tx - c.x, c.ty - c.y) < 2) {
      c.arrived = true;
      c.target.lit = 1;
      c.target.known = Math.max(c.target.known, 0.8);
      ring(c.target.x, c.target.y, c.color, 0.6, 900);
    }
    cx.save();
    cx.translate(c.x, c.y);
    cx.fillStyle = c.color;
    cx.strokeStyle = '#0C0A1E';
    cx.lineWidth = 1;
    cx.beginPath();
    cx.moveTo(0, 0);
    cx.lineTo(12, 5);
    cx.lineTo(6, 7);
    cx.lineTo(4, 13);
    cx.closePath();
    cx.fill();
    cx.stroke();
    const label = c.label + (c.text ? ' · ' + c.text : ''),
      h = Math.max(16, R / 18);
    cx.font = `${Math.max(10, R / 30)}px system-ui`;
    const w = cx.measureText(label).width + 12;
    cx.globalAlpha = 0.92;
    roundRect(14, 10, w, h, 6);
    cx.fill();
    cx.globalAlpha = 1;
    cx.fillStyle = '#0C0A1E';
    cx.fillText(label, 20, 10 + h * 0.7);
    cx.restore();
  }
  if (S.idle && nodes.length && Math.random() < dt / 900) {
    const a = nodes[(Math.random() * nodes.length) | 0],
      b = nodes[(Math.random() * nodes.length) | 0];
    if (a.b !== b.b) {
      flash(a, 2600);
      flash(b, 2600);
    }
  }
  // 飞向页面的光点（全屏叠层）
  fx.clearRect(0, 0, innerWidth, innerHeight);
  for (const f of flyers) {
    f.t += dt;
    const u = Math.min(1, f.t / f.life),
      e = 1 - Math.pow(1 - u, 3);
    if (!f.el.isConnected) {
      f.t = f.life + 1;
      continue;
    }
    const r = f.el.getBoundingClientRect(),
      tx = f.small ? r.left + r.width / 2 : r.left + 14,
      ty = r.top + r.height / 2;
    const mx = (f.x0 + tx) / 2 + (f.x0 < tx ? -40 : 40),
      my = Math.min(f.y0, ty) - 60;
    const x = qb(e, f.x0, mx, tx),
      y = qb(e, f.y0, my, ty);
    f.trail.push([x, y]);
    if (f.trail.length > 10) f.trail.shift();
    fx.lineCap = 'round';
    for (let j = 1; j < f.trail.length; j++) {
      fx.strokeStyle = f.col;
      fx.globalAlpha = (j / f.trail.length) * 0.7;
      fx.lineWidth = ((f.small ? 1.6 : 2.6) * j) / f.trail.length;
      fx.beginPath();
      fx.moveTo(...f.trail[j - 1]);
      fx.lineTo(...f.trail[j]);
      fx.stroke();
    }
    fx.globalAlpha = 1;
    fx.fillStyle = '#fff';
    fx.beginPath();
    fx.arc(x, y, f.small ? 1.8 : 2.6, 0, 6.29);
    fx.fill();
    if (u >= 1 && !f.hit) {
      f.hit = true;
      f.el.classList.remove('hit');
      void f.el.offsetWidth;
      f.el.classList.add('hit');
      f.el.style.setProperty('--hc', f.col);
    }
  }
  for (let i = flyers.length - 1; i >= 0; i--) if (flyers[i].t > flyers[i].life) flyers.splice(i, 1);
  fx.globalAlpha = 1;
  // 模型 Token 平滑上涨
  const tgt = S.base + S.tokens + S.live;
  if (Math.abs(tgt - S.disp) > 0.5) {
    S.disp += (tgt - S.disp) * Math.min(1, dt / 260);
    const v = Math.round(S.disp);
    if (v !== S.shown) {
      S.shown = v;
      $('m-tok').textContent = fmt(v);
    }
  }
  requestAnimationFrame(draw);
}
function sweep() {
  if (reduce) {
    nodes.forEach((n) => (n.lit = 0.3));
    return;
  }
  nodes.forEach((n, i) =>
    setTimeout(() => {
      n.lit = 0.6;
    }, i * 3),
  );
}
function phase(t, sub) {
  $('phase').textContent = t;
  if (sub) $('phaseSub').textContent = sub;
}

/* ================= 推理流 → 实时联想 ================= */
const lastAssoc = new Map();
let rtail = '',
  prevAssoc = null,
  prevAssocT = 0;
function scanThought(text) {
  const w = rtail + text,
    start = rtail.length,
    now = performance.now();
  rtail = w.slice(-60);
  const hit = new Set();
  for (const [k, o] of KEYS) {
    const i = w.indexOf(k, Math.max(0, start - k.length + 1));
    if (i < 0) continue;
    if (/\d$/.test(k) && (i + k.length === w.length || /\d/.test(w[i + k.length]))) continue; // 编号可能还没说完，等下一段
    if (hit.has(o)) continue;
    hit.add(o);
    if (now - (lastAssoc.get(o) || -1e9) < 6000) continue;
    lastAssoc.set(o, now);
    if (typeof o === 'string') {
      heat[o] = 1;
      focusB = o;
      continue;
    }
    associate(o);
  }
  // 思维探针：每段推理都朝当前关注的行业方向（没有就随机）伸出几根
  if (!reduce) {
    const n = Math.min(5, (1 + text.length / 25) | 0);
    for (let k = 0; k < n; k++) {
      const s = focusB && SPAN[focusB],
        a = s ? s[0] + Math.random() * (s[1] - s[0]) : Math.random() * 6.283;
      probes.push({
        a,
        len: R * (0.45 + Math.random() * 0.5),
        t: 0,
        life: 700 + Math.random() * 500,
        col: s ? COLOR[focusB] : '#B9A3FF',
      });
    }
    if (probes.length > 80) probes.splice(0, probes.length - 80);
  }
}
function associate(o) {
  const col = colOf(o),
    now = performance.now();
  o.lit = 1;
  o.known = Math.max(o.known, 0.35);
  const tagged = flashes.filter((f) => f.tag === '联想');
  if (tagged.length >= 6) tagged[0].t = tagged[0].life;
  flashes.push({ n: o, t: 0, life: 2400, tag: '联想' });
  if (!o.isM) {
    heat[o.b] = 1;
    focusB = o.b;
  }
  if (prevAssoc && now - prevAssocT < 12000) addLink(prevAssoc, o);
  prevAssoc = o;
  prevAssocT = now;
  sparks.push({ to: o, t: 0, col });
  M.assoc.add(o.id);
  src(o, '联想');
  const li = stream(`<i>深度思考 · 联想到</i>${esc(short(labelOf(o), 22))}`, false, col);
  setTimeout(() => {
    flyNode(o, li);
    flyNode(o, metEl('m-cand'), true);
  }, 450);
  counts();
}

/* ================= 计数、字幕、卡片 ================= */
const M = { cand: new Set(), assoc: new Set(), read: new Set(), ev: new Map(), meth: new Set() };
function bump(id, v) {
  const el = $(id);
  const s = fmt(v);
  if (el.textContent === s) return;
  el.textContent = s;
  const box = el.parentElement;
  box.classList.remove('bump');
  void box.offsetWidth;
  box.classList.add('bump');
}
function counts() {
  bump('m-cand', new Set([...M.cand, ...M.assoc]).size);
  bump('m-read', M.read.size);
  bump(
    'm-ev',
    [...M.ev.values()].reduce((a, b) => a + b, 0),
  );
  bump('m-meth', M.meth.size);
  bump('m-round', S.rounds);
  bump('m-tool', S.calls);
}
function needCount() {
  bump('m-need', document.querySelectorAll('.need dd span:not(.ph)').length);
}
function tokens() {
  /* 显示由 draw() 平滑追到 S.base + S.tokens + S.live */
}
function chip(id, text) {
  const box = metEl(id);
  if (!box) return;
  const c = document.createElement('i');
  c.className = 'chip';
  c.textContent = text;
  box.append(c);
  setTimeout(() => c.remove(), 2200);
}
// Token 流量：每秒新增的 Token（含实时估算），画成迷你柱
const hist = Array(40).fill(0);
let lastTgt = 0;
setInterval(() => {
  const tgt = S.base + S.tokens + S.live;
  hist.push(Math.max(0, tgt - lastTgt));
  hist.shift();
  lastTgt = tgt;
  const c = $('spark'),
    g = c.getContext('2d'),
    mx = Math.max(50, ...hist);
  g.clearRect(0, 0, c.width, c.height);
  hist.forEach((v, i) => {
    const h = Math.max(v ? 2 : 1, (v / mx) * c.height);
    g.fillStyle = v ? (v > mx * 0.6 ? '#C7D0FE' : '#7B80FF') : 'rgba(255,255,255,.12)';
    g.fillRect(i * 3, c.height - h, 2, h);
  });
  $('m-think').textContent = fmt(S.thinkAll);
  const live = $('live');
  if (thinking > 0.3) {
    live.hidden = false;
    live.innerHTML = `<i></i>深度思考 · ${esc(S.roundLabel)} · 本轮已想 ${fmt(S.roundThink)} 字 · ${Math.round(rate)} 字/秒`;
  } else live.hidden = true;
}, 1000);
function stream(html, warn, col) {
  const ul = $('stream');
  const li = document.createElement('li');
  if (warn) li.className = 'warn';
  if (col) li.style.setProperty('--c', col);
  li.innerHTML = (col ? '<s></s>' : '') + html;
  ul.prepend(li);
  while (ul.children.length > 8) ul.lastChild.remove();
  return li;
}
function say(kind, text, cls = '') {
  const d = document.createElement('div');
  d.className = `say ${kind} ${cls}`;
  const s = document.createElement('small');
  s.textContent = kind === 'u' ? '企业' : '小好';
  d.append(s, document.createTextNode(text));
  $('subs').append(d);
  while ($('subs').children.length > 240) $('subs').firstChild.remove();
  return d;
}
function dstate(s, sub) {
  $('dstate').textContent = s;
  $('dstate').classList.toggle('busy', /中$/.test(s));
  if (sub) $('dsub').textContent = sub;
  DSTATE = s;
}
let DSTATE = '待命';
const CHAIN0 = [...$('chain').children].map((li) => li.querySelector('small').textContent);
function chain(i, st) {
  const li = $('chain').children[i];
  li.classList.toggle('on', st === 'on');
  li.classList.toggle('doing', st === 'doing');
}
function chainNote(i, text) {
  const sm = $('chain').children[i].querySelector('small');
  if (sm.textContent === text) return;
  sm.textContent = text;
  sm.classList.remove('hit');
  void sm.offsetWidth;
  sm.classList.add('hit');
}
function tags(id, list, q) {
  const dd = $(id);
  const items = list.filter(Boolean).slice(0, q ? 4 : 3);
  dd.replaceChildren(
    ...items.map((x) => {
      const s = document.createElement('span');
      if (q) s.className = 'q';
      s.textContent = x.length > 30 ? x.slice(0, 30) + '…' : x;
      s.title = x;
      return s;
    }),
  );
  needCount();
}
function mode(m) {
  const v = { brief: ['简短初诊', 33], partial: ['部分章节', 66], full: ['完整报告', 100] }[m];
  if (!v) return;
  $('n-mode').textContent = v[0];
  $('n-bar').style.width = v[1] + '%';
}
function titleOf(text) {
  const t = String(text || '').trim();
  const lines = t.split('\n');
  if (lines.length > 1 && lines[0].length <= 30)
    return { title: lines[0], body: lines.slice(1).join('\n').trim() };
  const m = t.match(/^(.{6,28}?)[，。：:；]/);
  return { title: m ? m[1] : t.slice(0, 22), body: t };
}
let revealTimer = null;
function report(segments, animate) {
  S.segments = segments;
  clearInterval(revealTimer);
  const make = (s, i) => {
    const { title, body } = titleOf(s.text);
    const li = document.createElement('li');
    li.tabIndex = 0;
    li.title = '点击打开报告这一节';
    li.onclick = () => openReport(i);
    const b = document.createElement('b');
    b.textContent = `${i + 1}. ${title}`;
    const p = document.createElement('p');
    p.textContent = body;
    li.append(b, p);
    if ((s.projects || []).length) {
      const sm = document.createElement('small');
      sm.textContent = '参考：' + s.projects.map((x) => x.name).join('、');
      li.append(sm);
    }
    return li;
  };
  if (!animate || reduce) {
    $('rep').replaceChildren(...segments.map(make));
    $('openRep').hidden = !segments.length;
    return;
  }
  $('rep').replaceChildren();
  let k = 0;
  const step = () => {
    if (k >= segments.length) {
      clearInterval(revealTimer);
      $('openRep').hidden = false;
      return;
    }
    const li = make(segments[k], k);
    $('rep').append(li);
    flyCenter(li, '#C7D0FE');
    for (const p of segments[k].projects || []) {
      const n = byId.get(p.id);
      if (n) {
        flyNode(n, li, true);
        src(n, '采用');
      }
    }
    k++;
    chainNote(4, `已写 ${k}/${segments.length} 节`);
    li.scrollIntoView({ block: 'nearest' });
  };
  step();
  revealTimer = setInterval(step, 650);
}
function questions(segments) {
  const all = segments.map((s) => s.text).join('\n');
  return [
    ...new Set(
      (all.match(/[^。！？\n]{6,80}？/g) || []).map((q) =>
        q.replace(/^[，、\s]*(一个关键问题请你确认：|请你确认：|想请你确认：)?/, '').trim(),
      ),
    ),
  ].slice(0, 3);
}
function summaryOf(segments) {
  const first = titleOf(segments[0]?.text || '')
    .body.split(/(?<=。)/)
    .slice(0, 2)
    .join('');
  return first;
}

/* ================= 小好 工作日志：像编程 Agent 一样把每一步摆出来 ================= */
const WL = { el: null, steps: new Map(), n: 0, hidden: 0 };
function wlStart() {
  const d = document.createElement('div');
  d.className = 'say d work';
  d.innerHTML = '<small>小好 · 正在处理</small><ol class="wl"></ol><p class="think-line" hidden></p>';
  $('subs').append(d);
  while ($('subs').children.length > 240) $('subs').firstChild.remove();
  WL.el = d;
  WL.steps.clear();
  WL.n = 0;
  WL.hidden = 0;
}
function wl(key, text, state = 'doing', meta) {
  if (!WL.el) return null;
  const ol = WL.el.querySelector('.wl');
  let li = WL.steps.get(key);
  if (!li) {
    li = document.createElement('li');
    WL.steps.set(key, li);
    ol.append(li);
    WL.n++;
    const live = [...ol.children].filter((x) => !x.classList.contains('more'));
    if (live.length > 6) {
      live[0].remove();
      WL.hidden++;
      let more = ol.querySelector('.more');
      if (!more) {
        more = document.createElement('li');
        more.className = 'more';
        ol.prepend(more);
      }
      more.textContent = `…前面还有 ${WL.hidden} 步`;
    }
  }
  li.className = state;
  li.innerHTML = `<i></i><span>${esc(text)}</span>${meta ? `<small>${esc(meta)}</small>` : ''}`;
  if (state === 'doing')
    for (const [k, x] of WL.steps)
      if (k !== key && x.className === 'doing' && !k.startsWith('read:')) x.className = 'done';
  return li;
}
function wlThink(text) {
  if (!WL.el) return;
  const p = WL.el.querySelector('.think-line');
  const t = (p.dataset.raw || '') + text.replace(/\s+/g, ' ');
  p.dataset.raw = t.slice(-140);
  const tail = p.dataset.raw.slice(-70),
    cjk = (tail.match(/[\u4e00-\u9fff]/g) || []).length;
  if (cjk / Math.max(1, tail.length) < 0.45) return; // 模型偶尔用英文想，只展示中文思路
  p.hidden = false;
  p.textContent = '…' + tail;
}
function wlFinish() {
  if (!WL.el) return;
  for (const x of WL.steps.values()) if (x.className === 'doing') x.className = 'done';
  const p = WL.el.querySelector('.think-line');
  p.hidden = true;
  const sum = document.createElement('button');
  sum.type = 'button';
  sum.className = 'wl-sum';
  sum.textContent = `用时 ${clock(Date.now() - S.t0)} · ${S.rounds} 轮推理 · ${S.calls} 次工具调用 · 读了 ${M.read.size} 份档案 · 想了 ${fmt(S.think)} 字`;
  sum.onclick = () => WL.el?.classList.toggle('open');
  const el = WL.el;
  el.querySelector('small').textContent = '小好 · 本轮工作';
  el.append(sum);
  el.classList.add('fold');
  sum.onclick = () => el.classList.toggle('open');
  WL.el = null;
}

/* ================= 阶段播报：处理过程中先说一句，不让人干等 ================= */
const SAY = { audio: null, played: new Set(), cache: new Map() };
async function statusSay(key) {
  if (!S.speak || SAY.played.has(key) || (audio && !audio.paused) || (SAY.audio && !SAY.audio.paused)) return;
  SAY.played.add(key);
  try {
    let url = SAY.cache.get(key);
    if (!url) {
      const r = await fetch('api/tts', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ answerId: 'status:' + key }),
      });
      if (!r.ok) return;
      url = URL.createObjectURL(await r.blob());
      SAY.cache.set(key, url);
    }
    if (!S.busy || !S.speak || (audio && !audio.paused)) return;
    SAY.audio = new Audio(url);
    await SAY.audio.play();
  } catch (e) {
    /* 播报失败不影响访谈 */
  }
}

/* ================= 增量报告：按要点累积，本轮只新增或改写 ================= */
const REP = { items: new Map(), turn: 0, summary: '' };
const SECTIONS = ['现状与问题', '机会判断', '可借鉴的获奖案例', '落地路径', '风险与待确认'];
function mergeReport(segments, turn) {
  const changed = [];
  for (const sgm of segments) {
    const topic = (sgm.topic || titleOf(sgm.text).title).trim();
    const prev = REP.items.get(topic);
    const item = {
      topic,
      text: sgm.text,
      section: SECTIONS.includes(sgm.section) ? sgm.section : prev?.section || '机会判断',
      projects: sgm.projects || [],
      change: prev ? 'updated' : sgm.change === 'updated' ? 'updated' : 'new',
      turn,
      order: prev ? prev.order : REP.items.size,
    };
    REP.items.set(topic, item);
    changed.push(item);
  }
  REP.turn = turn;
  return changed;
}
function repList() {
  return [...REP.items.values()].sort(
    (a, b) => SECTIONS.indexOf(a.section) - SECTIONS.indexOf(b.section) || a.order - b.order,
  );
}
function firstSentence(t, n = 64) {
  const x = String(t || '')
    .replace(/\s+/g, ' ')
    .split(/(?<=[。！？])/)[0];
  return x.length > n ? x.slice(0, n) + '…' : x;
}
function typeIn(el, text, ms = 1100) {
  if (reduce) {
    el.textContent = text;
    return;
  }
  let i = 0;
  const n = text.length,
    step = Math.max(1, Math.ceil(n / (ms / 30)));
  el.textContent = '';
  el.classList.add('typing');
  const iv = setInterval(() => {
    i += step;
    el.textContent = text.slice(0, i);
    if (i >= n) {
      clearInterval(iv);
      el.classList.remove('typing');
    }
  }, 30);
}
function renderReport(animateTopics) {
  const items = repList();
  S.segments = items.map((i) => ({ text: i.topic + '\n' + i.text, projects: i.projects }));
  const ul = $('rep');
  ul.replaceChildren();
  if (REP.summary) {
    const li = document.createElement('li');
    li.className = 'sum';
    li.innerHTML = '<b>核心判断</b><p></p>';
    li.onclick = () => openReport();
    ul.append(li);
    const p = li.querySelector('p');
    animateTopics?.size ? typeIn(p, REP.summary, 1400) : (p.textContent = REP.summary);
  }
  let lastSec = '',
    k = 0;
  items.forEach((it, idx) => {
    if (it.section !== lastSec) {
      lastSec = it.section;
      const h = document.createElement('li');
      h.className = 'sec';
      h.textContent = it.section;
      ul.append(h);
    }
    const li = document.createElement('li');
    li.tabIndex = 0;
    li.title = '点击打开报告这一节';
    li.onclick = () => openReport(idx);
    const cur = it.turn === REP.turn;
    if (cur) li.className = it.change === 'updated' ? 'upd' : 'new';
    li.innerHTML = `<b>${esc(it.topic)}${cur ? `<em>${it.change === 'updated' ? '本轮更新' : '本轮新增'}</em>` : ''}</b><p></p>${
      it.projects.length
        ? `<small>${it.projects
            .slice(0, 2)
            .map((p) => esc(srcLabel(byId.get(p.id) || p)))
            .join('　')}</small>`
        : ''
    }`;
    ul.append(li);
    const p = li.querySelector('p'),
      txt = firstSentence(it.text, 80);
    if (animateTopics?.has(it.topic)) {
      const delay = 400 + k++ * 700;
      p.textContent = '';
      setTimeout(() => {
        typeIn(p, txt);
        flyCenter(li, '#C7D0FE');
        for (const pj of it.projects) {
          const n = byId.get(pj.id);
          if (n) {
            flyNode(n, li, true);
            src(n, '采用');
          }
        }
        li.scrollIntoView({ block: 'nearest' });
      }, delay);
    } else p.textContent = txt;
  });
  if (!items.length && !REP.summary) ul.innerHTML = '<li class="ph">访谈开始后，报告会边聊边写出来</li>';
  $('openRep').hidden = !items.length;
  $('r-quick').hidden = !items.length;
  if (!$('report').hidden && items.length) openReport();
}
function showFloat(changed) {
  if (!changed.length) return;
  $('floatBody').replaceChildren(
    ...changed.slice(0, 3).map((it) => {
      const d = document.createElement('div');
      d.className = 'fcard ' + (it.change === 'updated' ? 'upd' : 'new');
      d.innerHTML = `<em>${it.change === 'updated' ? '更新' : '新增'}</em><b>${esc(it.topic)}</b><p>${esc(firstSentence(it.text, 70))}</p>${
        it.projects.length
          ? `<div class="chips">${it.projects
              .slice(0, 2)
              .map((p) => {
                const n = byId.get(p.id) || p;
                return `<span data-c="${colOf(n)}">${esc(srcLabel(n))}</span>`;
              })
              .join('')}</div>`
          : ''
      }`;
      d.querySelectorAll('[data-c]').forEach((x) => x.style.setProperty('--c', x.dataset.c)); // 页面安全策略禁止内联 style，改由脚本设置
      d.onclick = () => openReport(repList().findIndex((x) => x.topic === it.topic));
      return d;
    }),
  );
  const f = $('float');
  f.hidden = false;
  f.classList.remove('in');
  void f.offsetWidth;
  f.classList.add('in');
}

/* ================= 右栏：知识来源实时整理 ================= */
const SRC = new Map();
const RANK = { 联想: 1, 候选: 2, 读档: 3, 比对: 3, 需授权: 3, 证据: 4, 未评分: 4, 评分: 5, 采用: 6 };
let srcHit = null,
  srcQueued = false;
function src(o, stage, extra, score) {
  if (!o) return;
  const r = SRC.get(o.id) || { o, rank: 0 };
  const rk = RANK[stage] || 1;
  if (rk >= r.rank) {
    r.stage = stage;
    r.rank = rk;
    r.extra = extra || '';
    if (score !== undefined) r.score = score;
  }
  r.t = performance.now();
  SRC.set(o.id, r);
  srcHit = o.id;
  if (!srcQueued) {
    srcQueued = true;
    requestAnimationFrame(renderSrc);
  }
}
function renderSrc() {
  srcQueued = false;
  const max = 5;
  const rows = [...SRC.values()].sort((a, b) => b.rank - a.rank || b.t - a.t).slice(0, max);
  $('srcN').textContent = SRC.size ? `${SRC.size} 个` : '';
  $('srcs').replaceChildren(
    ...rows.map((r) => {
      const li = document.createElement('li');
      li.style.setProperty('--c', colOf(r.o));
      if (r.o.id === srcHit) li.className = 'fresh';
      const o = r.o,
        meta = o.isM
          ? `创新方法库 · ${o.rid}${o.cat ? ' · ' + o.cat.replace(/^[A-Z]/, '') : ''}`
          : [o.year && `${o.year} 年`, o.award, '获奖项目'].filter(Boolean).join(' · ');
      li.innerHTML = `<i></i><span><a href="${esc(linkOf(o))}">${esc(o.isM ? o.name : o.name)}</a><small>${esc(meta)}</small></span><em class="k${r.rank}">${esc(r.stage)}${r.extra ? ' ' + esc(r.extra) : ''}</em>${r.score !== undefined && r.score !== null ? `<b><s data-w="${Math.round(r.score * 100)}"></s></b>` : ''}`;
      li.querySelectorAll('[data-w]').forEach((x) => (x.style.width = x.dataset.w + '%'));
      return li;
    }),
  );
  if (!rows.length)
    $('srcs').innerHTML = '<li class="ph">小好想到、读到、核对过的项目与方法会在这里排队</li>';
}

/* ================= 访谈 ================= */
const NAMES = {
  read_original_archive: '读取原始介绍',
  inno_capabilities: '核对资料库能力',
  inno_search_projects: '检索候选项目',
  inno_search_methods: '检索设计方法',
  inno_read_project: '读取档案',
  inno_read_method: '比对方法',
  inno_search_fields: '检索记录字段',
  inno_read_evidence: '核对证据',
  inno_prepare_research: '组装研究依据',
  map_need: '需求关联',
};
const tools = new Map();
function projName(id) {
  return byId.get(id)?.name || id;
}
function call(label) {
  S.calls++;
  counts();
}
function handle(e) {
  switch (e.type) {
    case 'session': {
      if (!S.sessionId) tabValue(draftFor(null), '');
      S.sessionId = e.id;
      setVisitUrl(e.id);
      saveDraft();
      trackVisit();
      break;
    }
    case 'work_started':
      stream(`<i>小好</i>${esc(e.text)}`);
      break;
    case 'stage':
      stream(`<i>阶段</i>${esc(e.text)}`);
      $('dsub').textContent = e.text;
      if (/整理/.test(e.text)) {
        writing = true;
        chain(4, 'doing');
        chainNote(4, e.text);
        wl('write', '整理要点和要说的话', 'doing');
        statusSay('write');
      }
      break;
    case 'catalog_progress':
      break;
    case 'catalog_ready':
      phase('全库检索 · 知识点亮');
      sweep();
      ring(CX, CY, '#C7D0FE', 6, 2200);
      stream(`<i>项目库</i>已载入项目和方法`);
      break;
    case 'model_wait': {
      S.rounds++;
      S.roundLabel = /^\d+$/.test(String(e.round))
        ? `第 ${e.round} 轮推理`
        : `${e.round}`.replace('评估', '迁移评估 ');
      dstate('思考中', S.roundLabel);
      ring(CX, CY, '#B9A3FF', 2.2, 1600);
      const li = stream(`<i>DeepSeek 思考模式</i>${esc(S.roundLabel)}`, false, '#B9A3FF');
      flyCenter(li, '#B9A3FF');
      flyCenter(metEl('m-round'), '#B9A3FF', true);
      wl('round:' + e.round, `深度思考 · ${S.roundLabel}`, 'doing');
      counts();
      break;
    }
    case 'reasoning_start':
    case 'thinking_started':
      thinking = 1;
      thinkingUntil = performance.now() + 1500;
      $('think').classList.add('on');
      if (e.type === 'reasoning_start') {
        S.roundThink = 0;
        rtail = '';
      }
      break;
    case 'reasoning_delta': {
      const n = (e.text || '').length;
      S.think += n;
      S.thinkAll += n;
      S.roundThink += n;
      S.live += n * 0.62;
      rateWin.push([performance.now(), n]);
      thinking = 1;
      thinkingUntil = performance.now() + 1500;
      $('thinkN').textContent = fmt(S.think);
      scanThought(e.text || '');
      wlThink(e.text || '');
      if (writing && performance.now() - (S.lastWriteFly || 0) > 160) {
        S.lastWriteFly = performance.now();
        flyCenter($('rep').parentElement, '#C7D0FE', true);
      }
      break;
    }
    case 'reasoning_end':
      thinkingUntil = performance.now();
      break;
    case 'delta':
      S.live += (e.text || '').length * 0.62;
      break;
    case 'analysis':
      if (e.text) {
        call();
        wl('understand', '理解你说的内容', 'done', firstSentence(e.text, 60));
        chain(1, 'doing');
        chainNote(0, '已整理企业自述');
      }
      break;
    case 'association': {
      if (!window.interviewDemo) call();
      chain(0, 'on');
      chain(1, 'on');
      chain(2, 'doing');
      if (e.need) {
        S.need = e.need;
        tags('n-need', [e.need]);
        CENTER = short(e.need);
        flyCenter(metEl('m-need'), '#E8B45A', true);
      }
      tags(
        'n-fn',
        (e.routes || []).map((r) => r.function),
      );
      tags('n-q', e.unknowns || [], true);
      const routes = e.routes || [];
      if (routes[0]) chainNote(1, `${routes.length} 条功能假设：${short(routes[0].function, 24)}`);
      let k = 0;
      for (const r of routes) {
        for (const p of r.projects || []) {
          M.cand.add(p.id);
          const n = byId.get(p.id);
          if (!n) continue;
          flash(n, 2400, '候选');
          src(n, '候选');
          sparks.push({ to: n, t: -k * 120, col: colOf(n) });
          moveTo('search', '检索项目', '#C7D0FE', n, short(p.name));
          if (prevAssoc) addLink(prevAssoc, n);
          k++;
        }
        for (const m of r.methods || []) {
          const mm = methodById.get(m?.method_id);
          if (mm) {
            mm.lit = 1;
            mm.known = 1;
            src(mm, '候选');
          }
        }
      }
      chainNote(2, `${new Set([...M.cand, ...M.assoc]).size} 个候选来源`);
      wl(
        'map',
        `抽象出 ${routes.length} 个要解决的功能`,
        'done',
        routes.map((r) => short(r.function, 16)).join(' / '),
      );
      wl('cand', `选出 ${k} 个候选`, 'done');
      statusSay('search');
      phase('跨行业联想 · 寻找来源', '需求 → 功能 → 做过同类功能的获奖项目');
      const li = stream(
        `<i>功能抽象</i>${esc(
          routes
            .map((r) => r.function)
            .join('；')
            .slice(0, 80),
        )}`,
        false,
        '#E8B45A',
      );
      flyCenter(li, '#E8B45A');
      counts();
      break;
    }
    case 'tool_start': {
      call();
      tools.set(e.id, e);
      const a = e.args || {},
        label = NAMES[e.name] || e.name;
      let li;
      if (a.project_id) {
        const n = byId.get(a.project_id);
        M.read.add(a.project_id);
        moveTo(
          e.name === 'inno_read_evidence' ? 'evidence' : 'read',
          label,
          '#9AA0FF',
          n,
          short(projName(a.project_id)),
        );
        li = stream(`<i>${label}</i>${esc(projName(a.project_id))}`, false, colOf(n));
        if (n) {
          src(n, '读档');
          flyNode(n, li);
          flyNode(n, metEl('m-read'), true);
          ring(n.x, n.y, colOf(n), 0.9);
        }
        wl(
          'read:' + a.project_id,
          `${e.name === 'read_original_archive' ? '读原始介绍' : '读档案'}《${short(projName(a.project_id), 16)}》`,
          'doing',
          n ? [n.year && n.year + ' 年', n.award].filter(Boolean).join(' · ') : '',
        );
        tools.get(e.id).wl = 'read:' + a.project_id;
      } else if (a.method_id) {
        const m = methodById.get(a.method_id);
        M.meth.add(a.method_id);
        if (m) {
          m.lit = 1;
          m.known = 1;
          moveTo('method', '比对方法', '#B9A3FF', m, short(`${m.rid} ${m.name}`));
          src(m, '比对', a.section === 'boundaries' ? '适用边界' : '');
        }
        li = stream(
          `<i>比对方法</i>${esc(m ? m.rid + ' ' + m.name : a.method_id)}${a.section === 'boundaries' ? ' · 适用边界' : ''}`,
          false,
          '#B9A3FF',
        );
        if (m) {
          flyNode(m, li);
          flyNode(m, metEl('m-meth'), true);
        }
        phase('方法迁移 · 比对设计方法');
        chainNote(3, `比对方法 ${M.meth.size} 种`);
        wl(
          'm:' + a.method_id,
          `比对方法《${m ? m.name : a.method_id}》`,
          'doing',
          m ? `创新方法库 ${m.rid}${a.section === 'boundaries' ? ' · 适用边界' : ''}` : '',
        );
      } else if (a.query !== undefined) {
        scan = { id: e.id, t0: performance.now() };
        li = stream(`<i>${label}</i>“${esc(a.query || '全部')}”`, false, '#C7D0FE');
        flyCenter(li);
        wl('q:' + e.id, `${label}“${short(a.query || '全部', 14)}”`, 'doing');
      } else {
        li = stream(`<i>${label}</i>`);
        flyCenter(li);
      }
      flyCenter(metEl('m-tool'), '#C7D0FE', true);
      counts();
      break;
    }
    case 'tool_result': {
      const st = tools.get(e.id);
      const name = e.name || st?.name;
      if (scan?.id === e.id) scan = null;
      const wk = st?.wl || 'q:' + e.id;
      const wli = WL.steps.get(wk);
      if (wli) wli.className = e.failed ? 'warn' : 'done';
      if (name === 'inno_search_projects' && !e.failed) {
        try {
          const d = JSON.parse(e.result.content.find((c) => c.type === 'text').text);
          for (const p of (d.data || []).slice(0, 12)) {
            M.cand.add(p.id);
            const n = byId.get(p.id);
            if (n) {
              flash(n, 2000, '检索命中');
              src(n, '候选');
              sparks.push({ to: n, t: 0, col: colOf(n) });
            }
          }
        } catch (err) {
          /* 结果格式不同则只计数 */
        }
      }
      if (name === 'inno_read_evidence' && !e.failed) {
        const pid = st?.args?.project_id;
        if (pid) M.ev.set('e:' + e.id, 1);
      }
      if (e.failed) stream(`<i>${esc(NAMES[name] || name)}</i>返回错误，已如实标注`, true);
      counts();
      break;
    }
    case 'tool_argument_retry':
      call();
      stream(
        `<i>${esc(NAMES[e.name] || '结构化调用')}</i>${esc(e.text || '参数未通过校验，重新生成')}`,
        true,
      );
      break;
    case 'candidate_status': {
      const n = byId.get(e.projectId);
      if (e.status === 'requires_auth') {
        if (n) {
          n.noscore = true;
          src(n, '需授权');
        }
        stream(`<i>读取档案</i>${esc(projName(e.projectId))} · 原件需授权，如实标注`, true);
      } else if (n && e.total) chainNote(2, `核验候选 ${e.completed}/${e.total}`);
      counts();
      break;
    }
    case 'graph_records': {
      const per = {};
      for (const r of e.records || []) if (r.projectId) per[r.projectId] = (per[r.projectId] || 0) + 1;
      for (const [pid, n] of Object.entries(per)) {
        M.ev.set(pid, Math.max(M.ev.get(pid) || 0, n));
        const node = byId.get(pid);
        if (node) {
          node.lit = 1;
          node.known = Math.max(node.known, 0.9);
          src(node, '证据', `${M.ev.get(pid)} 条`);
          ring(node.x, node.y, colOf(node), 1.1);
          flyNode(node, metEl('m-ev'), true);
        }
        if (n) {
          moveTo('evidence', '核对证据', '#9AA0FF', node, `${short(projName(pid), 10)} · ${n} 条记录`);
          wl('ev:' + pid, `核对证据《${short(projName(pid), 14)}》`, 'done', `${M.ev.get(pid)} 条记录`);
        }
      }
      counts();
      break;
    }
    case 'project_verified': {
      const n = byId.get(e.projectId);
      if (n) {
        n.known = 1;
        n.lit = 1;
        src(n, '读档', '已核验');
        ring(n.x, n.y, colOf(n), 1.3, 1600);
        const li = stream(`<i>档案已核验</i>${esc(n.name)}`, false, colOf(n));
        flyNode(n, li);
      }
      M.read.add(e.projectId);
      counts();
      break;
    }
    case 'association_scores': {
      chain(2, 'on');
      chain(3, 'doing');
      phase('知识迁移 · 逐项评估关联度', '光束越粗越亮，关联越强；未评分的不画光束');
      for (const a of e.assessments || []) {
        const n = byId.get(a.projectId);
        if (!n) continue;
        if (a.score === null || a.score === undefined) {
          if (/候选/.test(a.status || '')) continue;
          if (!n.noscore) {
            n.noscore = true;
            flash(n, 3200);
            src(n, '未评分');
            stream(`<i>关联评分</i>${esc(n.name)} · ${esc(a.status || '未评分')}（不画光束）`, true);
          }
          continue;
        }
        n.noscore = false;
        const had = beams.has(n.id);
        beam(n, a.score, `知识迁移 · ${a.score.toFixed(2)}`);
        src(n, '评分', a.score.toFixed(2), a.score);
        if (!had) {
          moveTo('judge', '迁移判断', '#FFFFFF', n, `${short(n.name, 10)} ${a.score.toFixed(2)}`);
          const li = stream(
            `<i>知识迁移</i>${esc(n.name)} → ${esc(short(CENTER, 10))} · 关联 ${a.score.toFixed(2)}${a.status ? ' · ' + esc(a.status) : ''}`,
            false,
            colOf(n),
          );
          flyNode(n, li);
          wl('s:' + n.id, `评估能借多少《${short(n.name, 14)}》`, 'done', `关联 ${a.score.toFixed(2)}`);
          statusSay('check');
        }
      }
      chainNote(3, `已评估 ${beams.size} 条迁移`);
      break;
    }
    case 'association_adopted':
      for (const id of e.projectIds || []) {
        const n = byId.get(id);
        if (n) {
          src(n, '采用');
          ring(n.x, n.y, colOf(n), 1.6, 1800);
        }
      }
      break;
    case 'assessment_complete':
      stream(`<i>迁移判断</i>已评估 ${e.completed}/${e.total}`);
      chainNote(3, `已评估 ${e.completed}/${e.total}`);
      break;
    case 'assessment_warning':
      stream(`<i>迁移判断</i>${esc(e.text)}`, true);
      break;
    case 'model_stats': {
      const u = Number(e.usage?.total_tokens) || 0;
      S.tokens += u;
      S.live = 0;
      if (u) {
        chip('m-tok', `+${fmt(u)}`);
        const box = metEl('m-tok');
        box.classList.remove('bump');
        void box.offsetWidth;
        box.classList.add('bump');
      }
      break;
    }
    case 'answer_start':
      dstate('思考中', '整理建议');
      break;
    case 'engagement': {
      const L = { casual: '随便聊聊', exploring: '在探索', serious: '认真咨询' }[e.engagement] || '';
      S.engagement = e.engagement;
      if (L) {
        const dd = $('n-eng');
        dd.innerHTML = `<span class="eng ${esc(e.engagement)}">${L}</span>`;
      }
      wl(
        'gate',
        `先判断你的来意：${L}`,
        'done',
        e.engagement === 'casual'
          ? '轻快回应，不跑整套研究'
          : e.engagement === 'exploring'
            ? '先轻后深，引导说出场景'
            : '完整研究',
      );
      break;
    }
    case 'answer_reply': {
      S.answerId = e.answerId;
      S.reply = e.text || '';
      if (S.reply) {
        wlFinish();
        say('d', S.reply, 'reply');
        if (S.speak) speak(e.answerId);
      }
      break;
    }
    case 'answer_segments': {
      chain(3, 'on');
      chain(4, 'doing');
      dstate('整理报告', '逐节写建议');
      phase('形成建议 · 逐节生成', '只写有依据的方向');
      writing = false;
      REP.summary = e.summary || REP.summary;
      const segs = e.segments || [];
      const changed = segs.every((x) => x.topic)
        ? mergeReport(segs, S.turnNo)
        : (REP.items.clear(), mergeReport(segs, S.turnNo));
      renderReport(new Set(changed.map((x) => x.topic)));
      showFloat(changed);
      chainNote(
        4,
        `本轮新增 ${changed.filter((x) => x.change === 'new').length} · 更新 ${changed.filter((x) => x.change === 'updated').length}`,
      );
      mode(e.reportMode);
      Object.values(cursors).forEach((c) => (c.on = false));
      ring(CX, CY, '#C7D0FE', 4, 2200);
      break;
    }
    case 'done': {
      chain(4, 'on');
      S.answerId = e.answerId;
      writing = false;
      if (e.sessionTokens) {
        S.base = e.sessionTokens;
        S.tokens = 0;
        S.live = 0;
      }
      [...$('subs').querySelectorAll('.pending')].forEach((x) => x.remove());
      if (e.light) {
        wlFinish();
        S.answerId = e.answerId;
        const q2 = questions([{ text: S.reply || '' }]);
        $('asks').innerHTML = q2.length
          ? '<span class="hd">小好想知道</span>' + q2.map((q) => `<div class="s">${esc(q)}</div>`).join('')
          : '';
        dstate('等待回答', touch ? '可以继续补充信息' : '按住空格回答');
        stream('<i>小好</i>轻快回应（未启动整套研究）', false, '#C7D0FE');
        break;
      }
      wlFinish();
      const segs = S.segments,
        qs = S.reply ? questions([{ text: S.reply }]) : questions(segs);
      if (!S.reply) say('d', summaryOf(segs) + (qs.length ? '\n' + qs[0] : ''));
      $('asks').innerHTML = qs.length
        ? '<span class="hd">小好想确认</span>' + qs.map((q) => `<div class="s">${esc(q)}</div>`).join('')
        : '';
      tags(
        'n-q',
        [
          ...new Set([...[...$('n-q').children].map((x) => x.textContent), ...qs.map((q) => q.slice(0, 20))]),
        ].slice(0, 5),
        true,
      );
      phase('建议已形成', '点开报告查看完整建议');
      stream('<i>小好</i>建议已形成', false, '#C7D0FE');
      dstate('等待回答', touch ? '可以继续补充信息' : '可以继续补充信息');
      if (S.speak && !S.reply) speak(S.answerId);
      break;
    }
    case 'error':
      failed(e.text);
      break;
  }
}
function failed(text) {
  wlFinish();
  say('d', `这一轮没有完成：${text}`, 'err');
  dstate('待命', '可以重试或换个说法');
  stream(`<i>本轮中断</i>${esc(text)}`, true);
  toast(text);
}
async function send(text) {
  if (restoring || flyout.open) return;
  text = String(text || '').trim();
  if (!text || S.busy || V.socket || V.starting) return;
  if (touch) {
    $('q').blur();
    follow = true;
  }
  idle(false);
  audio?.pause();
  S.busy = true;
  paintShortcut();
  S.think = 0;
  S.base += S.tokens;
  S.tokens = 0;
  S.live = 0;
  S.t0 = Date.now();
  thinking = 0;
  writing = false;
  $('openRep').hidden = true;
  $('q').value = '';
  autosize();
  updateControls();
  $('asks').innerHTML = '';
  say('u', text);
  chain(0, 'on');
  for (let i = 1; i < 5; i++) chain(i, 'off');
  CHAIN0.forEach((t, i) => chainNote(i, i ? t : '收到企业的新信息'));
  beams.forEach((b) => (b.done = true));
  flyCenter(metEl('m-need'), '#E8B45A', true);
  SRC.forEach((r) => {
    r.rank = 0;
    r.stage = '上轮';
    r.extra = '';
    r.score = undefined;
  });
  renderSrc();
  S.reply = '';
  S.turnNo = (S.turnNo || 0) + 1;
  SAY.played.clear();
  $('float').hidden = true;
  S.calls = S.calls;
  wlStart();
  wl('understand', '理解你说的内容', 'doing');
  statusSay('ack');
  dstate('思考中', '理解企业的业务与需求');
  stream('<i>小好</i>收到，开始分析');
  S.controller = new AbortController();
  try {
    const r = await fetch('api/chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ text, sessionId: S.sessionId }),
      signal: S.controller.signal,
    });
    if (!r.ok) {
      const d = await r.json().catch(() => ({}));
      throw Error(d.error || '访谈请求失败');
    }
    const dec = new TextDecoder();
    let pending = '';
    for await (const chunk of r.body) {
      pending += dec.decode(chunk, { stream: true });
      let i;
      while ((i = pending.indexOf('\n')) >= 0) {
        const line = pending.slice(0, i);
        pending = pending.slice(i + 1);
        if (line) {
          try {
            handle(JSON.parse(line));
          } catch (err) {
            /* 单条事件解析失败不影响整轮 */
          }
        }
      }
    }
  } catch (e) {
    if (e.name !== 'AbortError') {
      failed(e.message);
      if (!$('q').value) {
        $('q').value = text;
        autosize();
      }
    }
  } finally {
    S.busy = false;
    S.controller = null;
    saveDraft();
    trackVisit();
    paintShortcut();
    S.last = Date.now();
    updateControls();
  }
}
setInterval(() => {
  if (S.busy) $('m-time').textContent = clock(Date.now() - S.t0);
}, 500);
const clock = (ms) => {
  const s = Math.floor(ms / 1000);
  return `${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`;
};
function resetAll() {
  if (S.busy || V.socket || V.starting) return;
  if (!restoring && S.sessionId) saveDraft();
  if (!restoring) tabValue(draftFor(null), '');
  clearInterval(V.timer);
  SAY.audio?.pause();
  SAY.played.clear();
  $('r-body').replaceChildren();
  $('printDoc').replaceChildren();
  $('floatBody').replaceChildren();
  $('q').value = '';
  autosize();
  S.reply = '';
  document.querySelector('.side').scrollTop = 0;
  if (typeof updateControls === 'function') updateControls();

  clearInterval(V.timer);
  cancelMic();
  SAY.audio?.pause();
  $('q').value = '';
  autosize();
  S.need = '';
  S.reply = '';
  follow = true;
  S.controller?.abort();
  audio?.pause();
  clearInterval(revealTimer);
  S.sessionId = null;
  S.need = '';
  S.segments = [];
  S.base = 0;
  S.tokens = 0;
  S.live = 0;
  S.answerId = null;
  S.thinkAll = 0;
  S.rounds = 0;
  S.calls = 0;
  links.length = rings.length = sparks.length = probes.length = 0;
  SRC.clear();
  renderSrc();
  absorbed = 0;
  prevAssoc = null;
  focusB = null;
  scan = null;
  writing = false;
  $('openRep').hidden = true;
  CHAIN0.forEach((t, i) => chainNote(i, t));
  M.assoc.clear();
  if (!restoring) {
    setVisitUrl();
    paintShortcut();
  }
  $('subs').replaceChildren();
  say('d', '你好，我是小好。请介绍一下你的企业，以及现在最想解决的问题。');
  $('asks').innerHTML = '';
  $('n-need').innerHTML = '<span class="ph">等企业开口</span>';
  $('n-fn').replaceChildren();
  $('n-q').replaceChildren();
  $('n-mode').textContent = '—';
  $('n-bar').style.width = '0';
  $('rep').innerHTML = '<li class="ph">随访谈更新建议与依据</li>';
  $('stream').innerHTML = '<li>等待企业介绍</li>';
  for (let i = 0; i < 5; i++) chain(i, 'off');
  M.cand.clear();
  M.read.clear();
  M.ev.clear();
  M.meth.clear();
  counts();
  needCount();
  $('m-time').textContent = '00:00';
  $('m-think').textContent = '0';
  S.disp = 0;
  $('m-tok').textContent = '0';
  beams.clear();
  Object.values(cursors).forEach((c) => (c.on = false));
  nodes.forEach((n) => {
    n.known = 0;
    n.noscore = false;
  });
  methods.forEach((m) => (m.known = 0));
  REP.items.clear();
  REP.turn = 0;
  REP.summary = '';
  S.turnNo = 0;
  $('n-eng').innerHTML = '<span class="ph">看对方怎么说</span>';
  renderReport();
  $('float').hidden = true;
  WL.el = null;
  CENTER = '企业需求';
  phase('知识星图 · 待命');
  dstate('待命', '等待企业介绍');
  $('think').classList.remove('on');
  $('k-link').textContent = '开始访谈后生成';
}

/* 麦克风只在用户主动开始后开启。每次录音单独标记，隔离迟到的授权和连接事件。 */
const V = { seq: 0, ctx: null, level: 0, timer: null, socket: null, starting: false, ending: false };
const hold = $('t-hold');
let finger = null,
  topY = 0,
  started = 0;
function showHold() {
  const active = V.hold && (V.socket || V.starting);
  hold.classList.toggle('canceling', !!V.slip);
  hold.setAttribute('aria-pressed', String(!!active));
  hold.disabled = !!(S.busy || (!active && (V.socket || V.starting)));
  hold.querySelector('span').textContent = active
    ? V.ending
      ? '识别中…'
      : V.slip
        ? '松开取消'
        : V.starting
          ? '准备中…'
          : '松开发送'
    : S.busy
      ? '小好回复中'
      : '按住说话';
}
function beginHold(id, y) {
  if (finger !== null || S.busy || V.socket || V.starting) return;
  $('toast').hidden = true;
  $('q').blur();
  finger = id;
  topY = y;
  started = performance.now();
  V.slip = false;
  V.hold = true;
  V.auto = false;
  micStart().finally(() => {
    if (!V.socket && !V.starting && finger === id) {
      finger = null;
      V.hold = false;
      showHold();
    }
  });
}
function moveHold(id, y) {
  if (finger !== id) return;
  const slip = topY - y >= 48;
  if (V.slip !== slip) {
    V.slip = slip;
    showHold();
    dstate('倾听中', slip ? '松开取消' : '松开发送 · 上滑取消');
  }
}
function endHold(id, abort) {
  if (id !== finger || finger === null) return;
  finger = null;
  if (abort || V.slip || V.starting || performance.now() - started < 300) {
    const early = V.starting || performance.now() - started < 300;
    cancelMic();
    if (early && !abort) toast('请按住，看到“松开发送”再说话');
    return;
  }
  V.auto = true;
  micStop();
}
hold.oncontextmenu = (e) => e.preventDefault();
hold.onpointerdown = (e) => {
  if (e.button !== 0 || !e.isPrimary || finger !== null) return;
  e.preventDefault();
  try {
    hold.setPointerCapture(e.pointerId);
  } catch {
    return;
  }
  beginHold(e.pointerId, e.clientY);
};
hold.onpointermove = (e) => moveHold(e.pointerId, e.clientY);
hold.onpointerup = (e) => {
  moveHold(e.pointerId, e.clientY);
  endHold(e.pointerId, false);
};
hold.onlostpointercapture = hold.onpointercancel = (e) => endHold(e.pointerId, true);
hold.onkeydown = (e) => {
  if ([' ', 'Enter'].includes(e.key)) {
    e.preventDefault();
    if (!e.repeat) beginHold('key', 0);
  }
};
hold.onkeyup = (e) => {
  if ([' ', 'Enter'].includes(e.key)) {
    e.preventDefault();
    endHold('key', false);
  }
};
hold.onblur = () => endHold('key', true);
window.addEventListener('blur', () => {
  if (V.hold) cancelMic();
});

function updateControls() {
  if (!touch) return;
  const active = !!V.socket || V.starting;
  showHold();
  $('t-record').hidden = !!(active && V.hold);
  hold.hidden = !!(active && !V.hold);
  $('t-record').disabled = S.busy || V.ending;
  $('t-record').setAttribute('aria-pressed', String(active && !V.hold));
  $('t-record').querySelector('span').textContent =
    active && !V.hold ? (V.ending ? '识别中…' : V.starting ? '连接中…' : '结束录音') : '点按录音';
  $('t-cancel').hidden = !active || !!(V.hold && !V.ending);
  $('q').readOnly = active;
  $('t-send').disabled = active || S.busy || !$('q').value.trim();
}
function releaseMic() {
  V.stream?.getTracks().forEach((t) => t.stop());
  V.proc?.disconnect();
  V.src?.disconnect();
  V.mute?.disconnect();
  if (V.proc) V.proc.port.onmessage = null;
  V.stream = V.proc = V.src = V.mute = null;
  V.level = 0;
}
function finishMic(reason, undo = false, final = false) {
  const ok =
    V.auto && V.hold && final && V.pending && !V.slip && !reason && !undo && !document.hidden && !anySheet();
  const transcript = ok ? V.words.trim() : '';
  const draft = V.base;
  if (V.hold && !transcript && !undo)
    $('q').value = V.base + (V.words.trim() ? (V.base ? '\n' : '') + V.words : '');
  finger = null;
  V.hold = V.auto = V.slip = false;

  const ws = V.socket,
    changed = $('q').value !== V.base;
  ++V.seq;
  clearTimeout(V.timeoutEnd);
  clearTimeout(V.limit);
  clearTimeout(V.tail);
  clearTimeout(V.timeout);
  V.starting = V.ending = false;
  V.socket = null;
  releaseMic();
  ws?.close();
  V.live?.remove();
  V.live = null;
  $('mic').classList.remove('on', 'wait');
  if (transcript) {
    send(transcript);
    $('q').value = draft;
    autosize();
    updateControls();
    saveDraft();
    return;
  }
  if (undo) {
    $('q').value = V.base;
    autosize();
  }
  if (!touch) $('hint').innerHTML = '按住 <kbd>空格</kbd> 说话 · <kbd>Enter</kbd> 发送 · <kbd>Esc</kbd> 清除';
  if (reason) {
    toast(reason);
    dstate('待命', reason);
  } else if (undo) dstate('待命', '已取消录音');
  else if (!changed) dstate('待命', '没有听清，请再说一次');
  else if (touch) dstate('待确认', '核对文字后点发送');
  else armSend();
  updateControls();
  saveDraft();
}
function cancelMic() {
  if (V.socket || V.starting) finishMic('', true);
}
async function micStart() {
  if (window.interviewDemo) return toast('离线演示请使用文字输入');
  if (V.socket || V.starting || S.busy) return;
  if (!navigator.mediaDevices?.getUserMedia || !window.AudioWorkletNode || !window.AudioContext) {
    toast('浏览器不支持录音，请使用键盘语音输入或打字');
    return;
  }
  idle(false);
  clearInterval(V.timer);
  audio?.pause();
  SAY.audio?.pause();
  const seq = ++V.seq,
    valid = () => V.seq === seq;
  V.words = '';
  V.base = $('q').value;
  V.starting = true;
  updateControls();
  dstate('准备中', '请允许使用麦克风');
  V.timeout = setTimeout(() => {
    if (valid()) finishMic('录音连接超时，请重试或打字');
  }, 30000);
  try {
    if (!V.ctx) V.ctx = new AudioContext();
    const ctx = V.ctx;
    if (!V.worklet)
      V.worklet = ctx.audioWorklet.addModule('pcm-worklet.js').catch((e) => {
        V.worklet = null;
        throw e;
      });
    await Promise.all([ctx.resume(), V.worklet]);
    if (!valid()) return;
    const stream = await navigator.mediaDevices.getUserMedia({
      audio: { channelCount: 1, echoCancellation: true, noiseSuppression: true, autoGainControl: true },
      video: false,
    });
    if (!valid()) {
      stream.getTracks().forEach((t) => t.stop());
      return;
    }
    V.stream = stream;
    const url = new URL('api/asr', location.href);
    url.protocol = location.protocol === 'https:' ? 'wss:' : 'ws:';
    const ws = (V.socket = new WebSocket(url.href)),
      parts = {},
      queue = [],
      pendingParts = new Set();
    contextFrame(ws);
    let auto = 0;
    V.ready = false;
    V.pending = false;
    V.starting = false;
    updateControls();
    dstate('倾听中', V.hold ? '松开发送 · 上滑取消' : touch ? '说完后点结束录音' : '松开空格结束');
    $('mic').classList.add('on');
    if (!touch) $('hint').textContent = '正在听… 松开空格结束';
    follow = true;
    V.live = say('u', '正在听…', 'live');
    const sendPcm = (buf) => {
      const bytes = new Uint8Array(buf);
      let bin = '';
      for (const b of bytes) bin += String.fromCharCode(b);
      ws.send(JSON.stringify({ type: 'audio', audio: btoa(bin) }));
    };
    clearTimeout(V.timeout);
    V.timeout = setTimeout(() => {
      if (valid()) finishMic('语音连接超时，可重新录音或打字');
    }, 10000);
    ws.onmessage = (ev) => {
      if (!valid()) return;
      let v;
      try {
        v = JSON.parse(ev.data);
      } catch {
        return;
      }
      if (v.type === 'ready') {
        clearTimeout(V.timeout);
        V.ready = true;
        for (const buf of queue.splice(0)) sendPcm(buf);
        if (V.pending) ws.send(JSON.stringify({ type: 'finish' }));
      } else if (v.type === 'partial' || v.type === 'transcript') {
        const key = Number.isInteger(v.index) ? v.index : 1000 + auto;
        if (typeof v.text !== 'string') return;
        parts[key] = v.text;
        if (v.type === 'transcript') {
          pendingParts.delete(key);
          if (key >= 1000) auto++;
        } else if (v.text.trim()) pendingParts.add(key);
        const said = Object.keys(parts)
          .sort((a, b) => a - b)
          .map((i) => parts[i])
          .join('');
        V.words = said;
        if ((V.base + said).length + (V.base ? 1 : 0) > $('q').maxLength) {
          finishMic('文字过长，请分段录入');
          return;
        }
        $('q').value = V.hold ? said : V.base + said;
        autosize();
        V.live.lastChild.textContent = said || '正在听…';
        V.live.classList.toggle('final', v.type === 'transcript');
      } else if (v.type === 'closed' && v.final === true && V.pending) {
        if (pendingParts.size) finishMic('识别未完成，请核对文字');
        else finishMic('', false, true);
      } else if (v.type === 'error') finishMic('语音识别未完成，可编辑文字或重试');
    };
    ws.onclose = () => {
      if (valid()) finishMic(V.ending && !V.hold ? '' : '录音已断开，请检查文字或重试');
    };
    ws.onerror = () => {
      if (valid()) finishMic('语音连接失败，可重试或打字');
    };
    V.src = ctx.createMediaStreamSource(stream);
    V.proc = new AudioWorkletNode(ctx, 'guide-pcm');
    V.mute = ctx.createGain();
    V.mute.gain.value = 0;
    V.src.connect(V.proc);
    V.proc.connect(V.mute).connect(ctx.destination);
    V.proc.port.onmessage = (e) => {
      if (!valid() || V.pending) return;
      const pcm = new Int16Array(e.data);
      let sum = 0;
      for (let i = 0; i < pcm.length; i += 2) sum += pcm[i] * pcm[i];
      V.level = Math.min(1, Math.sqrt(sum / (pcm.length / 2 || 1)) / 5000);
      if (V.ready && ws.readyState === 1) sendPcm(e.data);
      else if (queue.length < 75) queue.push(e.data);
      else finishMic('连接慢，录音未发送，请重试');
    };
    V.limit = setTimeout(() => {
      if (valid() && !V.ending) {
        V.auto = false;
        finger = null;
        micStop();
        toast('已到两分钟，核对文字后再发送');
      }
    }, 120000);
  } catch (e) {
    if (valid())
      finishMic(
        e.name === 'NotAllowedError'
          ? '请允许麦克风权限，或直接打字'
          : '麦克风不可用，请使用键盘语音输入或打字',
      );
  }
}
function micStop() {
  if (V.starting) {
    cancelMic();
    return;
  }
  if (!V.socket || V.ending) return;
  const ws = V.socket;
  V.ending = true;
  updateControls();
  $('mic').classList.remove('on');
  $('mic').classList.add('wait');
  dstate('识别中', '正在转成文字');
  V.tail = setTimeout(() => {
    if (ws !== V.socket) return;
    V.pending = true;
    releaseMic();
    if (V.ready && ws.readyState === 1) ws.send(JSON.stringify({ type: 'finish' }));
    V.timeoutEnd = setTimeout(() => {
      if (ws === V.socket) finishMic('识别超时，请核对文字');
    }, 6000);
  }, 250);
}
addEventListener('pagehide', cancelMic);
document.addEventListener('visibilitychange', () => {
  if (document.hidden && (V.socket || V.starting)) finishMic('页面已离开，录音已停止');
});

function armSend() {
  $('mic').classList.remove('wait');
  clearInterval(V.timer);
  if (!$('q').value.trim()) {
    dstate('待命', '没有听清，请再说一次');
    return;
  }
  let n = 3;
  dstate('确认中', `${n} 秒后发送 · Esc 取消`);
  $('hint').innerHTML = `${n} 秒后自动发送 · <kbd>Enter</kbd> 立即发送 · <kbd>Esc</kbd> 取消`;
  V.timer = setInterval(() => {
    n--;
    if (n <= 0) {
      clearInterval(V.timer);
      send($('q').value);
    } else {
      dstate('确认中', `${n} 秒后发送 · Esc 取消`);
      $('hint').innerHTML = `${n} 秒后自动发送 · <kbd>Enter</kbd> 立即发送 · <kbd>Esc</kbd> 取消`;
    }
  }, 1000);
}
let lv = 0;
(function bars(t) {
  const on = $('mic').classList.contains('on');
  lv += ((on ? V.level : 0) - lv) * 0.35;
  [...$('mic').children].forEach((b, i) => {
    b.style.height = on
      ? 20 + (lv * 78 + 6) * (0.55 + 0.45 * Math.abs(Math.sin(t / 120 + i * 1.3))) + '%'
      : '22%';
  });
  requestAnimationFrame(bars);
})(0);

/* ================= 语音播报（服务端核对过的最终答复） ================= */
let audio = null;
async function speak(id) {
  if (!id) return;
  // 流式播放：直接把带编号的地址交给播放器，服务器边合成边下发，拿到第一段就开口
  try {
    const r = { url: 'api/tts?id=' + encodeURIComponent(id) };
    SAY.audio?.pause();
    audio?.pause();
    audio = new Audio(r.url);
    audio.onerror = () => toast('语音播报暂不可用，可看文字回复');
    audio.onplay = () => dstate('讲话中', '播报已核对的答复');
    audio.onended = () => {
      dstate('等待回答', touch ? '可以继续补充信息' : '按住空格回答');
      if (!touch) $('hint').innerHTML = '小好 说完了 · 按住 <kbd>空格</kbd> 回答';
    };
    await audio.play();
  } catch (e) {
    toast(e.message);
  }
}

/* ================= 已保存的访谈、导出、交接 ================= */
async function restoreVisit(d) {
  resetAll();
  S.sessionId = d.id;
  S.base = d.limits?.tokensUsed || 0;
  $('k-link').textContent = location.href;
  $('subs').replaceChildren();
  for (const t of d.turns) {
    say('u', t.user);
    if (t.failed) say('d', `这一轮没有完成：${t.failed}`, 'err');
    else if (t.reply) say('d', t.reply, 'reply');
    else if ((t.segments || []).length) say('d', summaryOf(t.segments));
  }
  const last = [...d.turns].reverse().find((t) => (t.segments || []).length);
  // 增量报告：有要点标题的轮次逐轮合并；旧格式只取最后一轮
  REP.items.clear();
  let tn = 0;
  for (const t of d.turns) {
    tn++;
    if (!(t.segments || []).length) continue;
    if (t.segments.every((x) => x.topic)) mergeReport(t.segments, tn);
    else {
      REP.items.clear();
      mergeReport(t.segments, tn);
    }
  }
  S.turnNo = tn;
  REP.turn = -1;
  REP.summary = [...d.turns].reverse().find((t) => t.summary)?.summary || '';
  renderReport();
  if (last) {
    mode(last.reportMode);
    if (last.need) {
      S.need = last.need;
      tags('n-need', [last.need]);
    }
    tags('n-fn', last.functions || []);
    const qs = last.reply ? questions([{ text: last.reply }]) : questions(last.segments);
    tags('n-q', [...(last.unknowns || []), ...qs.map((q) => q.slice(0, 20))].slice(0, 5), true);
    $('asks').innerHTML = qs.length
      ? '<span class="hd">小好想确认</span>' + qs.map((q) => `<div class="s">${esc(q)}</div>`).join('')
      : '';
    for (let i = 0; i < 5; i++) chain(i, 'on');
    if (last.need) CENTER = last.need.slice(0, 14);
    for (const s of last.segments)
      for (const p of s.projects || []) {
        const n = byId.get(p.id);
        if (n) {
          n.known = 1;
          flash(n, 4000);
          src(n, '采用');
        }
      }
  } // 未保存分值，恢复时不画光束
  needCount();
  counts();
  if (d.turns.length) {
    const label = REP.items.size ? '报告已整理' : '继续访谈';
    $('phase').textContent = '知识星图';
    $('phaseSub').textContent = REP.items.size ? '本场引用的项目已点亮' : '已恢复对话';
    $('stream').replaceChildren();
    stream('已恢复 ' + d.turns.length + ' 轮对话 · ' + label);
    const level = [...d.turns].reverse().find((x) => x.engagement)?.engagement;
    const stageName = { casual: '随便聊聊', exploring: '在探索', serious: '认真咨询' }[level];
    if (stageName) $('n-eng').textContent = stageName;
    if (!SRC.size) $('phaseSub').textContent = '已恢复对话';
  }
  dstate('等待回答', `第 ${d.turns.length} 轮`);
  S.segments = last?.segments || [];
  S.reply = d.turns.at(-1)?.reply || '';
  for (const item of repList())
    for (const ref of item.projects || []) {
      const obj = byId.get(ref.id) || methodById.get(ref.id);
      if (obj) src(obj, '采用');
    }
  renderSrc();
  $('subs').scrollTop = $('subs').scrollHeight;
}
/* The screen and the printable report share the same merged recommendations. */
const num = (i) => String(i).padStart(2, '0');
const textLines = (text) =>
  String(text || '')
    .trim()
    .split(/\n+/)
    .filter(Boolean)
    .map((line) => '<p>' + esc(line) + '</p>')
    .join('');
function reportContent(items) {
  const topics = [...new Set(items.map((it) => it.section))];
  const projects = new Set(items.flatMap((it) => it.projects.map((p) => p.id || p.name)).filter(Boolean));
  const facts = [`${S.turnNo || 1} 轮访谈`, `${items.length} 个要点`, `${projects.size} 个参考项目`];
  if ($('n-mode').textContent !== '—') facts.unshift($('n-mode').textContent);
  const plate = `<svg class="plate" aria-hidden="true" viewBox="0 0 196 148" fill="none">
    <g transform="translate(98 74) rotate(-24)" stroke="#556eca" stroke-width=".75">
    <circle r="61" stroke-opacity=".62"/>
    ${Array.from({ length: 12 }, (_, i) => `<ellipse rx="61" ry="${6 + i * 4.5}" stroke-opacity=".45" transform="rotate(${i * 5})"/>`).join('')}
    <ellipse rx="97" ry="23" stroke="#273991" stroke-width="1.15"/>
    <circle cx="97" r="3" fill="#293d98"/><circle cx="-78" cy="13.7" r="4" stroke="white" fill="#4867b8"/>
    <circle r="4" fill="#465bb9"/><circle r="9" stroke-opacity=".35"/></g></svg>`;
  const cover = `<header class="brief-title">
    ${plate}<div class="brief-brand">好设计馆 · 企业需求访谈报告</div>
    <h1>${esc(S.need || '企业创新建议')}</h1>
    <div class="facts-row">${facts.map((t) => '<span>' + esc(t) + '</span>').join('')}</div>
    </header>`;
  const lead = REP.summary
    ? `<div class="diagnosis"><strong>核心判断</strong>${textLines(REP.summary)}</div>`
    : '';
  let index = 0;
  const chapters = topics
    .map((name, i) => {
      const entries = items
        .filter((it) => it.section === name)
        .map((it) => {
          const sources = it.projects
            .map((x) => {
              const ref = byId.get(x.id) || methodById.get(x.id) || x;
              return `<a href="${esc(linkOf(ref))}">${esc(srcLabel(ref))}</a>`;
            })
            .join('');
          const updated = it.turn === REP.turn && it.change === 'updated';
          return `<section class="finding" data-i="${index++}"><h3>${esc(it.topic)}${updated ? '<em>本轮更新</em>' : ''}</h3>
        ${textLines(it.text)}${sources ? '<div class="evidence"><b>项目依据</b><div>' + sources + '</div></div>' : ''}</section>`;
        })
        .join('');
      return `<div class="chapter"><h2><span>${num(i + 1)}</span>${esc(name)}</h2>${entries}</div>`;
    })
    .join('');
  return {
    topics,
    html: `<article class="brief">${cover}${lead}${chapters}<footer>小好整理 · 未来设计实验室与好设计馆<br>建议基于本次访谈，项目经验的适用条件仍需现场核实。</footer></article>`,
  };
}
let previousFocus;
function openReport(at) {
  const items = repList();
  if (!items.length) {
    toast('还没有报告，先和小好聊一聊');
    return;
  }
  const { topics, html } = reportContent(items);
  const body = $('r-body'),
    nav = $('r-nav');
  if ($('report').hidden) previousFocus = document.activeElement;
  body.innerHTML = html;
  nav.innerHTML = ['报告概览', ...topics]
    .map(
      (t, i) =>
        `<button type="button" data-index="${i}"><span>${i ? num(i) : '<svg width="18" height="18" viewBox="0 0 20 20" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M3 3h5v5H3zM12 3h5v5h-5zM3 12h5v5H3zM12 12h5v5h-5z"/></svg>'}</span>${esc(t)}</button>`,
    )
    .join('');
  const buttons = [...nav.children],
    sections = [body.querySelector('.brief-title'), ...body.querySelectorAll('.chapter')];
  let last = -1,
    requested = -1,
    requestedTop = 0;
  function highlight() {
    let idx = 0;
    const top = body.getBoundingClientRect().top;
    sections.forEach((sec, i) => {
      if (sec.getBoundingClientRect().top <= top + 54) idx = i;
    });
    if (body.scrollTop > 5 && body.scrollHeight - body.scrollTop <= body.clientHeight + 3)
      idx = sections.length - 1;
    if (requested >= 0 && Math.abs(requestedTop - body.scrollTop) < 2) idx = requested;
    else requested = -1;
    if (idx === last) return;
    last = idx;
    buttons.forEach((el, i) => el.setAttribute('aria-current', i === idx ? 'location' : 'false'));
    const active = buttons[idx];
    if (
      active.offsetLeft < nav.scrollLeft ||
      active.offsetLeft + active.offsetWidth > nav.scrollLeft + nav.clientWidth
    )
      nav.scrollLeft = active.offsetLeft - 14;
    if (
      active.offsetTop < nav.scrollTop ||
      active.offsetTop + active.offsetHeight > nav.scrollTop + nav.clientHeight
    )
      nav.scrollTop = active.offsetTop - 14;
  }
  const jump = (el) => {
    body.scrollTop =
      el === sections[0]
        ? 0
        : body.scrollTop + el.getBoundingClientRect().top - body.getBoundingClientRect().top - 18;
    requested = sections.indexOf(el);
    requestedTop = body.scrollTop;
    highlight();
  };
  buttons.forEach((btn, i) => (btn.onclick = () => jump(sections[i])));
  sheet('report', true);
  $('app').inert = true;
  body.scrollTop = 0;
  body.onscroll = highlight;
  body.focus({ preventScroll: true });
  const target = typeof at === 'number' ? body.querySelector('section[data-i="' + at + '"]') : null;
  if (target) {
    target.classList.add('at');
    jump(target);
  } else highlight();
}
function closeReader() {
  $('app').inert = false;
  if (previousFocus?.isConnected) previousFocus.focus({ preventScroll: true });
  previousFocus = null;
}
async function exportPdf() {
  const id = S.sessionId;
  if (!id) {
    toast('还没有可导出的访谈');
    return;
  }
  const btn = $('r-pdf');
  if (btn.disabled) return;
  btn.disabled = true;
  try {
    const r = await fetch('api/session?id=' + encodeURIComponent(id), { cache: 'no-store' });
    if (!r.ok) throw Error();
    const d = await r.json();
    if (id !== S.sessionId) return;
    const items = repList();
    const date = new Date(d.created);
    const when = Number.isFinite(date.getTime()) ? date.toLocaleString('zh-CN', { hour12: false }) : '';
    const turns = d.turns
      .map((t, i) => {
        const notes = (t.segments || [])
          .filter(
            (s) =>
              !t.reply ||
              !items.some(
                (item) =>
                  item.text === s.text &&
                  (s.projects || []).every((ref) => item.projects.some((pr) => pr.id === ref.id)),
              ),
          )
          .map((s) => {
            const refs = (s.projects || [])
              .map((p) => `<li>${esc(p.name)} · ${SITE}/dossier/?project=${encodeURIComponent(p.id)}</li>`)
              .join('');
            return `<p>${s.topic ? '<b>' + esc(s.topic) + '</b>　' : ''}${esc(s.text)}</p>${refs ? '<ul class="pd-refs">' + refs + '</ul>' : ''}`;
          })
          .join('');
        return `<section class="pd-turn"><h3>第 ${i + 1} 轮</h3><div class="pd-q"><p><b>企业　</b>${esc(t.user)}</p></div>
      ${t.failed ? '<p>本轮未完成　' + esc(t.failed) + '</p>' : '<div class="pd-a">' + (t.reply ? '<p><b>小好　</b>' + esc(t.reply) + '</p>' : '') + notes + '</div>'}</section>`;
      })
      .join('');
    $('printDoc').innerHTML =
      (items.length ? reportContent(items).html : '') +
      `<div class="transcript"><header class="pd-head"><div><b>${items.length ? '附录 · ' : ''}逐轮访谈记录</b><span>好设计馆 · 小好</span></div><span>${esc(when)}</span></header>${turns}
      <footer class="pd-foot">关联分值表示资料支持的关联程度，不能用来预测成功率或收益。</footer></div>`;
    window.print();
  } catch (e) {
    toast('暂时无法导出，请稍后重试');
  } finally {
    btn.disabled = false;
  }
}

/* ================= 浮层、待机、键盘 ================= */
function sheet(id, on) {
  if (id === 'report' && !on && !$(id).hidden) closeReader();
  $(id).hidden = !on;
}
function anySheet() {
  return flyout.open || ['report', 'help', 'restart'].some((id) => !$(id).hidden);
}
function toast(t) {
  const el = $('toast');
  el.textContent = t;
  el.hidden = false;
  clearTimeout(el._t);
  el._t = setTimeout(() => (el.hidden = true), 3600);
}
const FACTS = () => [
  '从企业眼下遇到的困难聊起',
  '星图标出候选、已读和本轮引用的项目',
  '访谈报告会随新信息更新',
  '点击知识来源，查看项目档案',
];
let fi = 0;
setInterval(() => {
  if (S.idle) $('facts').textContent = FACTS()[fi++ % 4];
}, 3200);
function idle(on) {
  if (S.idle === on) return;
  S.idle = on;
  $('idle').hidden = !on;
  document.body.classList.toggle('idle-on', on);
  if (on) $('facts').textContent = FACTS()[0];
}
setInterval(() => {
  if (
    !S.busy &&
    !V.socket &&
    !V.starting &&
    !anySheet() &&
    !$('q').value &&
    document.activeElement !== $('q') &&
    Date.now() - S.last > 120000
  )
    idle(true);
}, 5000);
function autosize() {
  const q = $('q');
  q.style.height = 'auto';
  q.style.height = Math.min(q.scrollHeight, 160) + 'px';
}
$('q').addEventListener('input', autosize);
$('form').addEventListener('submit', (e) => {
  e.preventDefault();
  send($('q').value);
});
$('c-new').onclick = newInterview;
$('c-help').onclick = () => sheet('help', $('help').hidden);
document.querySelectorAll('[data-close]').forEach((b) =>
  b.addEventListener('click', () => {
    const id = b.dataset.close;
    if (id === 'float') $('float').hidden = true;
    else sheet(id, false);
  }),
);
['report', 'help', 'restart'].forEach((id) =>
  $(id).addEventListener('click', (e) => {
    if (e.target === $(id)) sheet(id, false);
  }),
); // 点遮罩也能关
$('r-pdf').onclick = () => exportPdf();
$('floatOpen').onclick = () => openReport();
$('openRep').onclick = () => openReport();
$('repOpen').onclick = () => openReport();
addEventListener('keydown', (e) => {
  S.last = Date.now();
  if (e.key === 'Escape' && !anySheet() && document.body.classList.contains('wide-view')) {
    toggleFull();
    return;
  }
  if (e.key === 'Escape' && !$('report').hidden) {
    e.preventDefault();
    sheet('report', false);
    return;
  }
  if (!$('report').hidden && ['Enter', ' '].includes(e.key)) return;
  if (S.idle) {
    idle(false);
    if (e.code !== 'Space') return;
  }
  if (e.isComposing || e.keyCode === 229 || (touch && (e.code === 'Space' || e.key === 'Enter'))) return;
  const inField = document.activeElement === $('q') || document.activeElement?.tagName === 'INPUT';
  if (e.key === 'Escape') {
    if (V.socket || V.starting) {
      cancelMic();
      return;
    }
    clearInterval(V.timer);
    if (anySheet()) {
      ['report', 'help', 'restart'].forEach((id) => sheet(id, false));
      return;
    }
    $('q').value = '';
    autosize();
    if (DSTATE === '确认中') dstate('待命', '已取消');
    $('hint').innerHTML = '按住 <kbd>空格</kbd> 说话 · <kbd>Enter</kbd> 发送 · <kbd>Esc</kbd> 清除';
    return;
  }
  if (
    !$('report').hidden &&
    (e.key === 'ArrowDown' || e.key === 'ArrowUp' || e.key === 'PageDown' || e.key === 'PageUp')
  ) {
    e.preventDefault();
    $('r-body').scrollBy({
      top: (e.key.includes('Down') ? 1 : -1) * innerHeight * (e.key.startsWith('Page') ? 0.7 : 0.2),
      behavior: 'smooth',
    });
    return;
  }
  if ((e.key === 'Enter' || e.code === 'Space') && document.activeElement?.tagName === 'BUTTON') return;
  if (e.key === 'Enter' && !e.shiftKey && document.activeElement?.tagName !== 'INPUT' && !anySheet()) {
    e.preventDefault();
    clearInterval(V.timer);
    send($('q').value);
    return;
  }
  if (e.code === 'Space' && !anySheet() && !(inField && $('q').value.trim())) {
    e.preventDefault();
    if (!e.repeat) {
      clearInterval(V.timer);
      micStart();
    }
    return;
  }
  if (inField || e.metaKey || e.ctrlKey || e.altKey) return;
  const k = e.key.toLowerCase();
  if (k === 'h' || k === '?') sheet('help', $('help').hidden);
  else if (k === 'v') $('report').hidden ? openReport() : sheet('report', false);
  else if (k === 'e') exportPdf();
  else if (k === 'n') newInterview();
  else if (k === 's') toggleSpeak();
  else if (k === 'p') {
    S.paused = !S.paused;
    toast(S.paused ? '星图动画已暂停' : '星图动画继续');
  } else if (k === 'i') idle(!S.idle);
  else if (k === 'f') toggleFull();
});
addEventListener('keyup', (e) => {
  if (!touch && e.code === 'Space' && (V.socket || V.starting)) micStop();
});

/* ================= 小好 形象（作者原图集） ================= */
// 三维模型预渲染，闺蜜机无须启动第二个 WebGL 上下文。
const ava = $('ava').getContext('2d'),
  img = new Image();
img.onload = () => {
  let last = -1;
  function draw() {
    if (!document.hidden) {
      const row = reduce
        ? 0
        : DSTATE === '倾听中'
          ? 1
          : DSTATE === '讲话中'
            ? 2
            : S.busy || DSTATE === '识别中'
              ? 3
              : 0;
      const frame = reduce ? 0 : Math.floor(performance.now() / [155, 117, 85, 106][row]) % 24;
      if (last !== row * 24 + frame) {
        last = row * 24 + frame;
        ava.clearRect(0, 0, 260, 280);
        ava.drawImage(
          img,
          (frame % 12) * 144,
          (2 * row + Math.floor(frame / 12)) * 160,
          144,
          160,
          4,
          0,
          252,
          280,
        );
      }
    }
    if (!reduce) setTimeout(draw, 70);
  }
  draw();
};
img.src = 'xiaohao.webp';

/* ================= 星球悬停：显示真实项目 / 方法标签 ================= */
let hoverN = null;
function pick(mx, my) {
  let best = null,
    bd = touch ? 27 : 14;
  for (const n of nodes) {
    if (n.dz < 0.3) continue;
    const d = Math.hypot(n.x - mx, n.y - my);
    if (d < bd) {
      bd = d;
      best = n;
    }
  }
  for (const m of methods) {
    const d = Math.hypot(m.x - mx, m.y - my);
    if (d < bd) {
      bd = d;
      best = m;
    }
  }
  return best;
}
function inspectPoint(e) {
  const r = cv.getBoundingClientRect(),
    mx = e.clientX - r.left,
    my = e.clientY - r.top,
    n = pick(mx, my),
    tip = $('tip');
  if (!n) {
    tip.hidden = true;
    hoverN = null;
    cv.style.cursor = '';
    return;
  }
  hoverN = n;
  n.lit = Math.max(n.lit, 0.9);
  cv.style.cursor = 'pointer';
  tip.innerHTML = n.isM
    ? `<em>创新方法库 · ${esc(n.rid)}</em><b>${esc(n.name)}</b><small>${esc((n.cat || '').replace(/^[A-Z]/, ''))}</small>`
    : `<em>${esc([n.year && n.year + ' 年', n.award].filter(Boolean).join(' · '))}</em><b>${esc(n.name)}</b><small>${esc(n.booth ? n.booth + ' · ' + n.b : n.b)}${SRC.get(n.id) ? ' · 本场' + esc(SRC.get(n.id).stage) : ''}</small>`;
  tip.style.setProperty('--c', colOf(n));
  tip.hidden = false;
  const w = tip.offsetWidth,
    h = tip.offsetHeight;
  tip.style.left = Math.min(r.width - w - 8, mx + 14) + 'px';
  tip.style.top = Math.max(8, my - h - 10) + 'px';
}
cv.addEventListener('mousemove', (e) => {
  if (!touch) inspectPoint(e);
});
cv.addEventListener('mouseleave', () => {
  $('tip').hidden = true;
  hoverN = null;
});
cv.addEventListener('click', () => {
  if (!touch && hoverN) previewKnowledge(hoverN);
});

function toggleSpeak() {
  if (window.interviewDemo) return toast('离线演示不使用语音服务');
  S.speak = !S.speak;
  $('t-speak').setAttribute('aria-pressed', String(S.speak));
  $('t-speak').querySelector('span').textContent = S.speak ? '播报开' : '播报关';
  if (!S.speak) {
    audio?.pause();
    SAY.audio?.pause();
    if (DSTATE === '讲话中') dstate('等待回答', '语音播报已关闭');
  } else if (!V.socket && !V.starting && S.answerId && !S.busy) speak(S.answerId);
  toast(S.speak ? '已开启自动播报' : '已关闭自动播报');
}
function newInterview() {
  if (!touch) {
    resetAll();
    return;
  }
  if (S.busy || V.socket || V.starting) {
    toast('请先结束录音或等待本轮回复');
    return;
  }
  if (S.sessionId || S.turnNo || $('q').value || $('subs').children.length > 1) sheet('restart', true);
  else toast('已准备好，可以开始访谈');
}
if (touch) {
  root.classList.add('touch');
  $('q').placeholder = '也可以打字输入';
  $('q').enterKeyHint = 'enter';
  $('hint').textContent = '';
  $('c-help').textContent = '使用说明';
  $('t-new').onclick = () => {
    sheet('restart', false);
    $('r-body').replaceChildren();
    $('printDoc').replaceChildren();
    $('floatBody').replaceChildren();
    showNotes = false;
    resetAll();
    updateControls();
    reflow();
  };
  $('t-speak').onclick = toggleSpeak;
  $('t-panel').onclick = () => {
    showNotes = !showNotes;
    reflow();
  };
  $('t-record').onclick = () => {
    if (V.socket || V.starting) micStop();
    else {
      $('q').blur();
      micStart();
    }
  };
  $('t-cancel').onclick = cancelMic;
  $('q').addEventListener('input', updateControls);
  $('q').addEventListener('focus', reflow);
  $('q').addEventListener('blur', reflow);
  $('t-dismiss').onclick = () => {
    $('q').blur();
    reflow();
  };

  $('idle').querySelector('p').textContent = '轻触屏幕开始访谈';
  $('idle').onclick = () => {
    S.last = Date.now();
    idle(false);
  };
  for (const name of ['pointerdown', 'touchmove', 'input', 'wheel'])
    addEventListener(
      name,
      () => {
        S.last = Date.now();
      },
      { passive: true },
    );
  window.visualViewport?.addEventListener('resize', reflow);
  window.visualViewport?.addEventListener('scroll', reflow);
  const subs = $('subs');
  let manualUntil = 0;
  for (const name of ['wheel', 'pointerdown', 'touchmove', 'keydown'])
    subs.addEventListener(
      name,
      () => {
        manualUntil = performance.now() + 900;
      },
      { passive: true },
    );
  subs.addEventListener(
    'scroll',
    () => {
      const bottom = subs.scrollHeight - subs.scrollTop - subs.clientHeight < 36;
      if (bottom || performance.now() < manualUntil) follow = bottom;
    },
    { passive: true },
  );
  const followLatest = () => {
    if (follow) subs.scrollTop = subs.scrollHeight;
  };
  if (window.ResizeObserver) new ResizeObserver(followLatest).observe(subs);
  const obs = new MutationObserver(() => {
    if (follow) subs.scrollTop = subs.scrollHeight;
  });
  obs.observe(subs, { childList: true, subtree: true, characterData: true });
  $('help').setAttribute('aria-label', '使用说明');
  $('help').querySelector('header b').textContent = '触屏访谈';
  $('help').querySelector('dl').innerHTML =
    '<dt>说话</dt><dd>按住说话，松开后识别完成即发送。上滑取消。首次使用请允许麦克风，单次最多两分钟。</dd><dt>发送</dt><dd>想先核对文字，请用旁边的点按录音，结束后手动发送。也可以打字。识别时会参考本场访谈的行业术语。</dd><dt>查看</dt><dd>滑动对话回看内容，轻点星图查看项目和方法。</dd>';
  $('help').querySelector('p:last-child').hidden = true;
  const tip = $('tip');
  cv.addEventListener('click', (e) => {
    inspectPoint(e);
    if (!hoverN) return;
    const link = document.createElement('a');
    link.href = linkOf(hoverN);
    link.textContent = '查看详情';
    tip.append(link);
    const r = cv.getBoundingClientRect();
    tip.style.top =
      Math.max(5, Math.min(e.clientY - r.top - 10 - tip.offsetHeight, r.height - tip.offsetHeight - 5)) +
      'px';
  });
  document.addEventListener('pointerdown', (e) => {
    if (!tip.contains(e.target) && e.target !== cv) tip.hidden = true;
  });
  updateControls();
}

const fullButton = $('t-full'),
  element = document.documentElement;
const nativeFull = () => document.fullscreenElement || document.webkitFullscreenElement;
function syncFull() {
  const on = !!nativeFull() || document.body.classList.contains('wide-view');
  fullButton.setAttribute('aria-pressed', String(on));
  fullButton.querySelector('span').textContent = on ? '退出全屏' : '全屏';
  requestAnimationFrame(() => {
    applyLayout();
    skySize();
    renderSrc();
  });
}
async function toggleFull() {
  const enter = element.requestFullscreen || element.webkitRequestFullscreen;
  const leave = document.exitFullscreen || document.webkitExitFullscreen;
  try {
    if (nativeFull()) await leave.call(document);
    else if (document.body.classList.contains('wide-view')) document.body.classList.remove('wide-view');
    else if (enter && document.fullscreenEnabled !== false) await enter.call(element);
    else throw Error();
  } catch {
    if (!nativeFull()) {
      document.body.classList.add('wide-view');
      toast('已展开访谈区。隐藏浏览器栏请使用设备的全屏功能');
    }
  }
  syncFull();
}
fullButton.onclick = toggleFull;
for (const name of ['fullscreenchange', 'webkitfullscreenchange']) document.addEventListener(name, syncFull);

$('r-quick').onclick = () => openReport();
/* ================= 启动 ================= */
document.querySelectorAll('[data-mc]').forEach((e) => e.style.setProperty('--mc', e.dataset.mc));
// Two views share one native modal. Do not navigate the interview or embed an external page.
const flyout = $('visit-layer'),
  headTitle = $('visit-title'),
  inner = $('visit-content'),
  closeVisit = $('visit-close');
let opening = null,
  overlayKind = '',
  overlayReturn = '',
  restoring = false;
function box(tag, cls = '', text = '') {
  const el = document.createElement(tag);
  if (cls) el.className = cls;
  if (text) el.textContent = text;
  return el;
}
function control(label, fn, cls = '') {
  const el = box('button', cls, label);
  el.type = 'button';
  el.onclick = fn;
  return el;
}
function showVisit(kind, label) {
  if (V.socket || V.starting || DSTATE === '确认中') {
    toast('请先结束录音');
    return false;
  }
  if (flyout.open) return false;
  overlayKind = kind;
  headTitle.textContent = label;
  inner.replaceChildren();
  inner.scrollTop = 0;
  flyout.dataset.mode = kind;
  $('visit-close').textContent = kind === 'source' && !$('report').hidden ? '返回报告' : '返回访谈';
  flyout.showModal();
  closeVisit.focus({ preventScroll: true });
  overlayReturn = location.href;
  try {
    history.pushState({ ivLayer: true }, '', location.href);
  } catch {}
  return true;
}
function hideVisit(back = false) {
  if (!flyout.open) return;
  opening?.abort();
  opening = null;
  overlayKind = '';
  flyout.close();
  inner.replaceChildren();
  S.last = Date.now();
  if (!back && history.state?.ivLayer) history.back();
}
flyout.oncancel = (e) => {
  e.preventDefault();
  hideVisit();
};
flyout.onclick = (e) => {
  if (e.target === flyout) hideVisit();
};
closeVisit.onclick = () => hideVisit();
window.addEventListener('popstate', () => {
  if (flyout.open) hideVisit(true);
  if (overlayReturn && location.href !== overlayReturn) history.replaceState(null, '', overlayReturn);
  overlayReturn = '';
});
window.addEventListener(
  'keydown',
  (e) => {
    if (!flyout.open) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      hideVisit();
    }
    e.stopImmediatePropagation();
  },
  true,
);
function row(title, body) {
  const el = box('section', 'iv-block');
  el.append(box('h3', '', title), box('p', '', body));
  return el;
}
function previewKnowledge(o) {
  if (!o) return;
  if (window.interviewDemo) return toast('离线示例不对应真实档案');
  window.open(new URL(linkOf(o), SITE).href, '_blank', 'noopener,noreferrer');
}
document.addEventListener(
  'click',
  (e) => {
    const a =
      e.target.closest('#srcs a,#r-body .evidence a,#tip a') ||
      e.target.closest('#srcs li')?.querySelector('a');
    if (!a) return;
    e.preventDefault();
    e.stopPropagation();
    const url = new URL(a.href),
      id = url.searchParams.get('project');
    if (id) previewKnowledge(byId.get(id) || { id, name: a.textContent });
    else {
      const method = methods.find((o) => new URL(linkOf(o), location.origin).pathname === url.pathname);
      if (method) previewKnowledge(method);
      else toast('这条方法暂时无法读取');
    }
  },
  true,
);

// Access only sessions entered on this tab, or intentionally saved on this browser.
const historyKey = (window.interviewDemo ? 'demo.' : 'live.') + 'gd.interview.recent.1',
  pinKey = (window.interviewDemo ? 'demo.' : 'live.') + 'gd.interview.pinned.1',
  mem = new Map();
const validVisit = (id) => typeof id === 'string' && /^[a-z0-9_-]{1,80}$/i.test(id);
const ivbutton = $('iv-history');
function tabValue(key, value) {
  try {
    if (value === undefined) return sessionStorage.getItem(key);
    if (value) sessionStorage.setItem(key, value);
    else sessionStorage.removeItem(key);
  } catch {
    if (value === undefined) return mem.get(key);
    if (value) mem.set(key, value);
    else mem.delete(key);
  }
}
function listOf(saved = false) {
  try {
    const rows = JSON.parse((saved ? localStorage.getItem(pinKey) : tabValue(historyKey)) || '[]');
    return rows
      .filter((o) => validVisit(o.id) && Number.isFinite(o.when) && Number.isFinite(o.turns))
      .slice(0, 30);
  } catch {
    return [];
  }
}
function persist(list, saved = false) {
  const raw = JSON.stringify(list.slice(0, 30));
  if (saved) {
    try {
      localStorage.setItem(pinKey, raw);
    } catch {
      return false;
    }
  } else tabValue(historyKey, raw);
  return true;
}
function allVisits() {
  const list = listOf(),
    seen = new Set(list.map((o) => o.id));
  return list
    .concat(listOf(true).filter((o) => !seen.has(o.id)))
    .sort((a, b) => (b.access || b.when) - (a.access || a.when));
}
const draftFor = (id) => (window.interviewDemo ? 'demo.' : 'live.') + 'gd.interview.draft.1.' + (id || 'new');
function saveDraft() {
  if (!restoring && !V.socket && !V.starting) tabValue(draftFor(S.sessionId), $('q').value);
}
function bringDraft() {
  $('q').value = tabValue(draftFor(S.sessionId)) || '';
  autosize();
  if (typeof updateControls === 'function') updateControls();
}
$('q').addEventListener('input', saveDraft);
addEventListener('pagehide', saveDraft);
function paintShortcut() {
  const recent = allVisits()[0];
  ivbutton.classList.toggle('has-record', !!recent);
  $('iv-continue').hidden = !!(S.sessionId || S.busy || !recent || restoring || $('q').value);
}
$('q').addEventListener('input', paintShortcut);
function trackVisit(when) {
  if (!validVisit(S.sessionId) || !S.turnNo) return;
  const list = listOf(),
    prev = list.find((o) => o.id === S.sessionId);
  const first = $('subs').querySelector('.say.u:not(.live)')?.lastChild?.textContent || '';
  const o = {
    id: S.sessionId,
    turns: S.turnNo,
    access: Date.now(),
    when: Number(when) || Date.now(),
    title: (S.need || prev?.title || first || '企业需求访谈').replace(/\s+/g, ' ').slice(0, 48),
  };
  const rest = list.filter((x) => x.id !== o.id);
  for (const old of rest.slice(29)) tabValue(draftFor(old.id), '');
  persist([o, ...rest]);
  const pins = listOf(true);
  if (pins.some((p) => p.id === o.id))
    persist([{ id: o.id, when: o.when, turns: o.turns }, ...pins.filter((x) => x.id !== o.id)], true);
  paintShortcut();
}
function visitUrl(id) {
  const u = new URL(location.href);
  if (id) u.searchParams.set('s', id);
  else u.searchParams.delete('s');
  return u.pathname + u.search;
}
function setVisitUrl(id) {
  const url = visitUrl(id);
  history.replaceState(history.state, '', url);
  if (flyout.open || overlayReturn) overlayReturn = location.href;
  $('k-link').textContent = id ? location.href : '开始访谈后生成';
}
function recognizeLink(text) {
  try {
    const url = new URL(text.trim(), location.origin);
    if (url.origin !== location.origin || url.pathname !== '/') return '';
    const id = url.searchParams.get('s');
    return /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/i.test(id || '') ? id : '';
  } catch {
    return '';
  }
}
function visitList() {
  inner.replaceChildren();
  const notice = box('p', 'iv-status', '本页最近访问的访谈。关闭标签页后，只保留你主动存到这台设备的入口。');
  const status = box('p', 'iv-message');
  status.setAttribute('role', 'status');
  status.id = 'iv-message';
  inner.append(notice, status);
  const list = box('div', 'iv-list'),
    pins = listOf(true),
    all = allVisits();
  if (!all.length)
    list.append(row('暂无记录', '以前聊过？从浏览器历史中复制带有 ?s= 的访谈网址，在下方找回。'));
  for (const rec of all) {
    const current = rec.id === S.sessionId,
      pinned = pins.some((o) => o.id === rec.id);
    const line = box('div', 'iv-line');
    const select = control(
      '',
      () => {
        if (current) hideVisit();
        else loadVisit(rec.id);
      },
      'iv-resume',
    );
    const date = new Date(rec.when).toLocaleString('zh-CN', {
      month: 'numeric',
      day: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: false,
    });
    select.append(
      box('strong', '', rec.title || '已保留的访谈'),
      box(
        'span',
        '',
        [
          date,
          rec.turns + ' 轮',
          current ? '当前访谈' : '继续访谈',
          tabValue(draftFor(rec.id)) ? '有草稿' : '',
        ]
          .filter(Boolean)
          .join('　'),
      ),
    );
    const ops = box('div', 'iv-ops');
    const pin = control(pinned ? '取消保留' : '保留到本机', () => {
      if (restoring) return;
      if (!pinned && pin.dataset.confirm !== 'yes') {
        status.textContent = '使用这台设备和浏览器的人都可以打开已保留的访谈。共享屏幕请谨慎保留。';
        pin.dataset.confirm = 'yes';
        pin.textContent = '确认保留';
        pin.focus();
        return;
      }
      const others = listOf(true).filter((o) => o.id !== rec.id);
      if (!pinned && others.length >= 30) {
        status.textContent = '本机已保留 30 条，请先移除一条。';
        return;
      }
      if (!persist(pinned ? others : [{ id: rec.id, when: rec.when, turns: rec.turns }, ...others], true)) {
        status.textContent = '此浏览器无法保存本机记录。';
        return;
      }
      paintShortcut();
      visitList();
    });
    const remove = control(
      '移除',
      () => {
        if (restoring) return;
        if (remove.dataset.confirm !== 'yes') {
          status.textContent = '只移除这条历史入口和本页草稿，不删除本机保存的报告。';
          remove.dataset.confirm = 'yes';
          remove.textContent = '确认移除';
          return;
        }
        if (
          pinned &&
          !persist(
            listOf(true).filter((o) => o.id !== rec.id),
            true,
          )
        ) {
          status.textContent = '无法移除本机记录';
          return;
        }
        persist(listOf().filter((o) => o.id !== rec.id));
        tabValue(draftFor(rec.id), '');
        paintShortcut();
        visitList();
      },
      'iv-remove',
    );
    ops.append(pin, remove);
    line.append(select, ops);
    list.append(line);
  }
  inner.append(list);
  const form = box('form', 'iv-find'),
    field = box('input');
  field.type = 'text';
  field.placeholder = '粘贴带 ?s= 的访谈链接';
  field.autocomplete = 'off';
  field.maxLength = 2048;
  field.setAttribute('aria-label', '原访谈链接');
  const go = control('找回访谈', () => form.requestSubmit());
  form.append(field, go);
  form.onsubmit = (ev) => {
    ev.preventDefault();
    const id = recognizeLink(field.value);
    if (!id) {
      status.textContent = '请输入本站原访谈的完整链接，需包含 ?s= 或 &s= 后的访谈编号。';
      return;
    }
    loadVisit(id);
  };
  inner.append(form, box('p', 'iv-status', '仅使用自己的访谈链接。持有链接的人可以查看该场记录。'));
}
ivbutton.onclick = () => {
  if (S.busy || restoring) {
    toast('请等待本轮完成');
    return;
  }
  saveDraft();
  if (showVisit('history', '历史访谈')) visitList();
};
$('iv-continue').onclick = () => {
  const item = allVisits()[0];
  if (item) loadVisit(item.id);
};
async function loadVisit(id, initial = false) {
  if (restoring || S.busy || V.socket || V.starting || !validVisit(id)) return;
  if (!initial) saveDraft();
  restoring = true;
  const modal = flyout.open,
    field = $('iv-message'),
    ctrl = new AbortController(),
    timeout = setTimeout(() => ctrl.abort(), 14000);
  if (modal) opening = ctrl;
  const app = $('app');
  app.inert = true;
  if (field) field.textContent = '正在恢复访谈…';
  try {
    const r = await fetch('api/session?id=' + encodeURIComponent(id), {
      cache: 'no-store',
      signal: ctrl.signal,
      referrerPolicy: 'no-referrer',
    });
    if (r.status === 404) throw Error('missing');
    const d = r.ok ? await r.json() : null;
    if (!d || d.id !== id || !Array.isArray(d.turns) || !d.turns.length) throw Error('empty');
    if (modal && opening !== ctrl) return;
    await restoreVisit(d);
    setVisitUrl(id);
    trackVisit(d.updated || Date.parse(d.created));
    bringDraft();
    if (modal) hideVisit();
  } catch (e) {
    if (modal && opening !== ctrl) return;
    const message =
      e.message === 'missing'
        ? '暂未找到已保存的轮次，请检查链接或稍后重试。'
        : '访谈暂时无法恢复，请稍后重试。';
    if (initial) {
      $('q').value = tabValue(draftFor(id)) || '';
      if (typeof updateControls === 'function') updateControls();
      autosize();
    }
    if (field) field.textContent = message;
    else toast(message);
  } finally {
    clearTimeout(timeout);
    restoring = false;
    app.inert = false;
    paintShortcut();
    if (opening === ctrl) opening = null;
  }
}

applyLayout();
skySize();
if (!reduce) requestAnimationFrame(skyDraw);
requestAnimationFrame(draw);
await loadCatalog();
resize();
if (window.interviewDemo) {
  if ($('k-speak')) $('k-speak').textContent = '关';
  $('q').placeholder = '例如，换一批零件要停机半小时';
}
const sid = new URLSearchParams(location.search).get('s');
if (sid) await loadVisit(sid, true);
else {
  bringDraft();
  paintShortcut();
}
