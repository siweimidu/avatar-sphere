/*!
 * AvatarSphere 1.0.0 — 零依赖 · Canvas 2D 伪 3D 头像星球
 * 原理：斐波那契球面布点 → 四元数姿态 → 正交投影 → 2×2 仿射切向压缩，做出"头像贴在球面上"的效果。
 * 授权：MIT。无外部依赖，可直接 <script> 引入或作为 ESM 副作用导入。
 */
(function (root, factory) {
  if (typeof module === 'object' && module.exports) module.exports = factory();
  else root.AvatarSphere = factory();
})(typeof globalThis !== 'undefined' ? globalThis : this, function () {
  'use strict';

  const TAU = Math.PI * 2;
  const clamp = (v, a, b) => (v < a ? a : v > b ? b : v);
  const fmt = n => (n >= 10000 ? (n / 1000).toFixed(1).replace(/\.0$/, '') + 'k' : String(n));
  const reduced = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
  // 文本测量共享上下文与宽度缓存（_fitName 每帧调用几十次，绝不能每次都 createElement('canvas')）
  let _mc2d = null;
  const _twCache = new Map();
  function _measureW(s, fs) {
    if (!_mc2d) _mc2d = document.createElement('canvas').getContext('2d');
    _mc2d.font = '600 ' + fs.toFixed(1) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
    return _mc2d.measureText(s).width;
  }
  function hexToRgb01(str) {
    if (!str) return null;
    let t = String(str).trim();
    if (t[0] !== '#') return null;
    if (t.length === 4) t = '#' + t[1] + t[1] + t[2] + t[2] + t[3] + t[3];
    if (t.length < 7) return null;
    const n = parseInt(t.slice(1, 7), 16);
    if (isNaN(n)) return null;
    return [((n >> 16) & 255) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
  }

  /* ───────────────────────── 四元数 ───────────────────────── */
  const qAxis = (x, y, z, a) => {
    const s = Math.sin(a / 2);
    return [x * s, y * s, z * s, Math.cos(a / 2)];
  };
  function qMul(p, q) {
    const x = p[0], y = p[1], z = p[2], w = p[3];
    const a = q[0], b = q[1], c = q[2], d = q[3];
    let r = [
      w * a + x * d + y * c - z * b,
      w * b + y * d + z * a - x * c,
      w * c + z * d + x * b - y * a,
      w * d - x * a - y * b - z * c,
    ];
    const l = Math.hypot(r[0], r[1], r[2], r[3]) || 1;
    return [r[0] / l, r[1] / l, r[2] / l, r[3] / l];
  }
  const qConj = q => [-q[0], -q[1], -q[2], q[3]];
  const qRot = (v, q) => {
    const x = v[0], y = v[1], z = v[2];
    const a = q[0], b = q[1], c = q[2], d = q[3];
    const j = 2 * (b * z - c * y), k = 2 * (c * x - a * z), l = 2 * (a * y - b * x);
    return [x + d * j + b * l - c * k, y + d * k + c * j - a * l, z + d * l + a * k - b * j];
  };
  // 把单位向量 from 转到 to 所需的最小旋转
  function axisAngle(from, to) {
    const d = clamp(from[0] * to[0] + from[1] * to[1] + from[2] * to[2], -1, 1);
    let ax = from[1] * to[2] - from[2] * to[1];
    let ay = from[2] * to[0] - from[0] * to[2];
    let az = from[0] * to[1] - from[1] * to[0];
    const l = Math.hypot(ax, ay, az);
    if (l < 1e-7) {
      if (d > 0) return { axis: [0, 1, 0], angle: 0 };
      const t = Math.abs(from[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0];
      ax = from[1] * t[2] - from[2] * t[1];
      ay = from[2] * t[0] - from[0] * t[2];
      az = from[0] * t[1] - from[1] * t[0];
    }
    const n = Math.hypot(ax, ay, az) || 1;
    return { axis: [ax / n, ay / n, az / n], angle: Math.acos(d) };
  }

  /* ───────────────────────── 球面布点 ───────────────────────── */
  function fibonacci(n) {
    const pts = [];
    for (let i = 0; i < n; i++) {
      if (n === 1) { pts.push([0, 0, 1]); break; }
      if (n === 2) {
        const a = TAU * i / n + Math.PI / 2;
        pts.push([0.55 * Math.sin(a), 0.55 * Math.cos(a), Math.sqrt(1 - 0.3025)]);
        continue;
      }
      if (n === 3) {
        const a = TAU * i / n;
        pts.push([0.55 * Math.sin(a), 0.55 * Math.cos(a), Math.sqrt(1 - 0.3025)]);
        continue;
      }
      const y = 1 - (2 * i + 1) / n;
      const h = Math.sqrt(Math.max(0, 1 - y * y));
      const a = i * Math.PI * (3 - Math.sqrt(5));
      pts.push([h * Math.sin(a), y, h * Math.cos(a)]);
    }
    return pts;
  }

  /* ───────────────────────── 默认值 ───────────────────────── */
  const LABELS = {
    all: '全部',
    search: '搜索名字或账号',
    empty: '没有匹配的结果',
    hint: '拖动旋转 · 滚轮缩放 · 点击查看',
    visit: '打开主页',
    save: '保存图片',
    pause: '暂停',
    play: '继续',
    reset: '复位',
    zoomIn: '放大',
    zoomOut: '缩小',
    people: '人',
    interactions: '次互动',
    cta: '查看',
    noCors: '头像域名未开启 CORS，图片已显示但导出受限',
  };

  const LIGHT = {
    paper: '#faf9f5',
    ballHi: '#fdfbf4',
    ballMid: '#ece5d5',
    ballLo: '#d3cab6',
    ballRim: '#bfb59f',
    shadow: 'rgba(110,84,48,.26)',
    shadeHi: 'rgba(255,255,255,.20)',
    shadeLo: 'rgba(104,78,44,.30)',
    halo: 'rgba(201,100,66,.34)',
    halo2: 'rgba(120,140,93,.30)',
    dot: '#c96442',
    ring: 'rgba(255,255,255,.92)',
    tile: '#fffdf9',
    tileInk: '#2b2417',
    ink: '#3d3929',
    accent: '#c96442',
    far: 0.10,
    near: 1,
    groups: ['#b0562f', '#6f8f5f', '#9c87f5', '#d9a15f', '#79b0bd', '#c987a0'],
  };
  const DARK = {
    paper: '#262624',
    ballHi: '#4a4a43',
    ballMid: '#33332f',
    ballLo: '#232320',
    ballRim: '#55534a',
    shadow: 'rgba(0,0,0,.55)',
    shadeHi: 'rgba(255,255,255,.10)',
    shadeLo: 'rgba(0,0,0,.42)',
    halo: 'rgba(217,119,87,.50)',
    halo2: 'rgba(140,160,111,.38)',
    dot: '#d97757',
    ring: 'rgba(38,38,36,.92)',
    tile: '#3b3b35',
    tileInk: '#f6f2e7',
    ink: '#f1f1ef',
    accent: '#d97757',
    far: 0.14,
    near: 1,
    groups: ['#e08d6f', '#8ca06f', '#a99bf0', '#d9a15f', '#79b0bd', '#c987a0'],
  };

  /* 额外色板：与页面 data-palette 对应 */
  const PALETTES = {
    light: LIGHT,
    dark: DARK,
    forest: {
      paper: '#0e241d', ballHi: '#1d4a3a', ballMid: '#123529', ballLo: '#0a2119', ballRim: '#2a5c49',
      shadow: 'rgba(0,0,0,.55)', shadeHi: 'rgba(255,255,255,.08)', shadeLo: 'rgba(0,0,0,.46)',
      halo: 'rgba(232,196,106,.50)', halo2: 'rgba(120,190,150,.36)', dot: '#e8c46a',
      ring: 'rgba(10,28,22,.92)', tile: '#174032', tileInk: '#f3ead2', ink: '#f3ead2', accent: '#e8c46a',
      far: 0.16, near: 1, groups: ['#e8c46a', '#7fc8a2', '#6fb3c9', '#d9a15f', '#c987a0', '#a99bf0'],
    },
    sun: {
      paper: '#fff5e6', ballHi: '#fff0d6', ballMid: '#fbe0b4', ballLo: '#efc488', ballRim: '#d9a45f',
      shadow: 'rgba(150,90,30,.24)', shadeHi: 'rgba(255,255,255,.24)', shadeLo: 'rgba(150,84,20,.30)',
      halo: 'rgba(217,119,47,.38)', halo2: 'rgba(196,150,60,.30)', dot: '#d9772f',
      ring: 'rgba(255,250,240,.94)', tile: '#fffaf0', tileInk: '#3a2410', ink: '#4a2f14', accent: '#d9772f',
      far: 0.10, near: 1, groups: ['#d9772f', '#b08a2e', '#c96442', '#8a7bc8', '#4f7a86', '#9c6b7a'],
    },
    ocean: {
      paper: '#eef5f7', ballHi: '#f7fcfd', ballMid: '#dcecf1', ballLo: '#b9d4de', ballRim: '#8fb4c2',
      shadow: 'rgba(40,80,100,.24)', shadeHi: 'rgba(255,255,255,.24)', shadeLo: 'rgba(30,70,90,.30)',
      halo: 'rgba(56,130,160,.36)', halo2: 'rgba(201,100,66,.28)', dot: '#2f7f9e',
      ring: 'rgba(250,254,255,.94)', tile: '#f7fcfd', tileInk: '#17323d', ink: '#1f3d49', accent: '#2f7f9e',
      far: 0.10, near: 1, groups: ['#2f7f9e', '#c96442', '#788c5d', '#8a7bc8', '#b0762e', '#9c6b7a'],
    },
    rose: {
      paper: '#fbf1ee', ballHi: '#fff8f5', ballMid: '#f6e0d8', ballLo: '#e3c2b5', ballRim: '#cfa392',
      shadow: 'rgba(120,60,40,.24)', shadeHi: 'rgba(255,255,255,.24)', shadeLo: 'rgba(110,50,30,.28)',
      halo: 'rgba(201,100,66,.38)', halo2: 'rgba(160,90,120,.28)', dot: '#c96442',
      ring: 'rgba(255,250,247,.94)', tile: '#fff9f6', tileInk: '#3a221a', ink: '#4a2a20', accent: '#c96442',
      far: 0.10, near: 1, groups: ['#c96442', '#a0607a', '#788c5d', '#b0762e', '#4f7a86', '#8a7bc8'],
    },
  };

  const DEFAULTS = {
    items: null,
    url: null,
    sizeMode: 'equal',        // equal | weight
    ringMode: 'group',        // none | group | value
    ringThreshold: 0,         // ringMode=value 时，超过该值的头像加主色环
    emphasis: true,           // 高权重头像优先落在正面格位
    autoRotate: true,
    sweep: 0.1,               // 自动滚转角速度（rad/s）
    zoom: 1,
    minZoom: 0.62,
    maxZoom: 3.6,
    theme: 'light',           // light | dark
    layoutMode: 'sphere',     // sphere | rings | mosaic
    showLabels: false,        // 显示名字
    showCounts: false,        // 显示互动分
    showRank: false,          // 前三名金色描边 + 名次徽章
    owner: null,              // rings 视图中心人物 { name, handle, avatar }
    mosaicRatio: '1:1',       // 拼图导出比例 a:b
    mosaicGap: 12,            // 拼图间距（0-30）
    mosaicShape: 'rounded',   // rounded | circle | square
    mosaicCols: 0,            // 0 = 自动列数
    maxItems: 2500,
    groupColors: null,
    groupLabels: null,
    labels: null,
    chrome: { search: true, dock: true, detail: true, hint: true },
    onSelect: null,
    onHover: null,
    onReady: null,
    onFilter: null,
  };

  const CHROME_DEFAULT = { search: true, dock: true, detail: true, hint: true };

  /* ───────────────────────── 头像精灵 ───────────────────────── */
  function hash(str) {
    let h = 5381;
    for (let i = 0; i < str.length; i++) h = ((h << 5) + h + str.charCodeAt(i)) >>> 0;
    return h;
  }
  function initials(name) {
    const s = String(name || '?').trim();
    if (!s) return '?';
    const m = s.replace(/^@/, '');
    if (/[\u4e00-\u9fa5]/.test(m)) return m.slice(-2);
    const parts = m.split(/[\s_\-.]+/).filter(Boolean);
    if (parts.length > 1) return (parts[0][0] + parts[1][0]).toUpperCase();
    return m.slice(0, 2).toUpperCase();
  }
  const hex2rgb = (h) => {
    let s = String(h).trim().replace('#', '');
    if (s.length === 3) s = s.split('').map((c) => c + c).join('');
    const n = parseInt(s, 16);
    return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
  };
  // 把组色按 t 混进底色，得到低饱和的"淡彩纸片"色，避免整球变成糖果色
  const mixHex = (fg, bg, t) => {
    try {
      const a = hex2rgb(fg), b = hex2rgb(bg);
      return `rgb(${a.map((v, i) => Math.round(v + (b[i] - v) * t)).join(',')})`;
    } catch (e) {
      return bg;
    }
  };
  function proceduralAvatar(item, theme) {
    const c = document.createElement('canvas');
    c.width = c.height = 160;
    const g = c.getContext('2d');
    const h = hash(item.id || item.name || 'x');
    const pal = theme.groups;
    const tint = pal[(h % pal.length + pal.length) % pal.length];
    // 15% 组色 + 85% 纸色：一眼能分出组，又不刺眼
    const tile = theme.tile || '#fffdf9';
    g.fillStyle = mixHex(tint, tile, 0.88);
    g.fillRect(0, 0, 160, 160);
    // 左上柔光，给纸片一点厚度
    const glow = g.createRadialGradient(52, 38, 0, 52, 38, 150);
    glow.addColorStop(0, 'rgba(255,255,255,.55)');
    glow.addColorStop(1, 'rgba(255,255,255,0)');
    g.fillStyle = glow;
    g.fillRect(0, 0, 160, 160);
    g.fillStyle = mixHex(tint, theme.tileInk || '#2b2417', 0.36);
    g.beginPath();
    g.arc(80, 60, 26, 0, TAU);
    g.fill();
    g.beginPath();
    g.ellipse(80, 140, 48, 34, 0, Math.PI, TAU);
    g.fill();
    return c;
  }
  // 圆形裁切 + 居中 cover 填充
  function avatarTile(src, item, theme) {
    const S = 164, s = 160, o = 2;
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = S;
    const c = canvas.getContext('2d');
    c.beginPath();
    c.arc(S / 2, S / 2, s / 2, 0, TAU);
    c.closePath();
    c.save();
    c.clip();
    c.fillStyle = theme.tile || theme.paper;
    c.fillRect(0, 0, S, S);
    if (src) {
      const iw = src.naturalWidth || src.width, ih = src.naturalHeight || src.height;
      const side = Math.min(iw, ih);
      const sx = (iw - side) / 2, sy = (ih - side) / 2;
      c.drawImage(src, sx, sy, side, side, o, o, s, s);
    } else {
      c.drawImage(proceduralAvatar(item, theme), o, o, s, s);
    }
    c.restore();
    c.lineWidth = 4.5;
    c.strokeStyle = theme.ring;
    c.beginPath();
    c.arc(S / 2, S / 2, s / 2 - 1, 0, TAU);
    c.stroke();
    const mips = [canvas];
    for (const size of [92, 50, 28]) {
      const t = document.createElement('canvas');
      t.width = t.height = size;
      const tc = t.getContext('2d');
      tc.imageSmoothingQuality = 'high';
      tc.drawImage(canvas, 0, 0, size, size);
      mips.push(t);
    }
    return mips;
  }

  /* ───────────────────────── 数据适配 ───────────────────────── */
  function normalize(raw, opts) {
    let list = raw;
    if (!Array.isArray(list)) {
      list = raw && (raw.users || raw.items || raw.data || raw.people);
    }
    if (!Array.isArray(list)) list = [];
    if (list.length > opts.maxItems) list = list.slice(0, opts.maxItems);
    return list.map((r, i) => {
      if (r == null || typeof r !== 'object') r = { name: String(r) };
      const handle = String(r.handle ?? r.username ?? r.screen_name ?? r.login ?? '').replace(/^@/, '');
      const id = String(r.id ?? r.user_id ?? r.key ?? handle ?? i);
      const name = String(r.name ?? r.nickname ?? r.display_name ?? handle ?? '#' + (i + 1));
      const value = Number(r.value ?? r.count ?? r.total ?? r.weight ?? r.score ?? 1);
      const group = String(r.group ?? r.kind ?? r.category ?? r.type ?? 'default');
      const avatar = r.avatar || r.avatar_url || r.img || r.image || r.picture || null;
      let url = r.url || r.link || r.href || null;
      if (!url && handle) url = /^[a-z]+:/i.test(r.profile || '') ? r.profile : 'https://x.com/' + handle;
      return {
        id, name, handle,
        avatar,
        value: Number.isFinite(value) && value > 0 ? value : 1,
        group,
        url,
        meta: r.meta || r.desc || null,
        raw: r,
      };
    });
  }

  /* ───────────────────────── 组件 ───────────────────────── */
  class AvatarSphere {
    constructor(host, options = {}) {
      if (typeof host === 'string') host = document.querySelector(host);
      if (!host) throw new Error('AvatarSphere: 找不到容器元素');
      this.host = host;
      this.opts = Object.assign({}, DEFAULTS, options);
      this.chrome = Object.assign({}, CHROME_DEFAULT, options.chrome || {});
      this.labels = Object.assign({}, LABELS, options.labels || {});
      this.groupLabels = Object.assign({}, options.groupLabels || {});

      this.all = [];
      this.view = [];
      this.groups = [];
      this.filterKey = 'all';
      this.selected = null;
      this.hot = null;
      this.orientation = [0, 0, 0, 1];
      this.focus = null;
      this.autoPrev = null;
      this.velocity = [0, 0];
      this.sweep = 0;
      this.ringSpin = 0;
      this.ownerSprite = null;
      this.zoom = this.opts.zoom;
      this.run = this.opts.autoRotate && !reduced();
      this.dirty = true;
      this.prev = 0;
      this.freeze = 0;
      this.painted = [];
      this.ripples = [];
      this.jelly = 0;
      this.jellyVel = 0;
      this.hotScale = 1;
      this.hotVel = 0;
      this.intro = reduced() ? 1 : 0;
      this.tainted = false;
      this.destroyed = false;
      this.W = 0; this.H = 0; this.cx = 0; this.cy = 0; this.R = 120; this.dpr = 1;
      this.ballKey = '';
      this._fingers = new Map();
      this._resizeObserver = null;
      this._searchOpen = false;
      this._matchIndex = 0;
      this._matches = [];

      this.theme = this._theme();
      this._build();
      this._bind();
      this._resize();
      host.__sphere = this;
      this._loop = this._loop.bind(this);
      this._raf = requestAnimationFrame(this._loop);

      if (this.opts.items) this.setItems(this.opts.items);
      else if (this.opts.url) this.load(this.opts.url);
      else this._syncChrome();
    }

    /* ── 主题 ── */
    _theme() {
      const picked = PALETTES[this.opts.theme] || (this.opts.theme === 'dark' ? DARK : LIGHT);
      const base = Object.assign({}, LIGHT, picked);
      const cs = getComputedStyle(this.host);
      // 画布配色以内置调色板为准，避免 data-theme 切换时序读到上一套 --as-* 变量
      const g = (n, d) => d;
      const groups = this.opts.groupColors || base.groups;
      const out = {
        paper: g('--as-paper', base.paper),
        ballHi: g('--as-ball-hi', base.ballHi),
        ballMid: g('--as-ball-mid', base.ballMid),
        ballLo: g('--as-ball-lo', base.ballLo),
        ballRim: g('--as-ball-rim', base.ballRim),
        shadow: g('--as-shadow', base.shadow),
        halo: g('--as-halo', base.halo),
        halo2: g('--as-halo-2', base.halo2),
        dot: g('--as-dot', base.dot),
        ring: g('--as-ring', base.ring),
        tile: base.tile,
        tileInk: base.tileInk,
        ink: g('--as-ink', base.ink),
        accent: g('--as-accent', base.accent),
        shadeHi: base.shadeHi,
        shadeLo: base.shadeLo,
        far: base.far,
        near: base.near,
        groups,
      };
      out.dark = picked === DARK || picked.dark === true || this.opts.theme === 'dark' || this.opts.theme === 'forest';
      return out;
    }

    /* ── DOM ── */
    _el(tag, cls, parent) {
      const n = document.createElement(tag);
      if (cls) n.className = cls;
      if (parent) parent.appendChild(n);
      return n;
    }
    _build() {
      const host = this.host;
      host.classList.add('as-root');
      host.setAttribute('data-theme', this.theme.dark ? 'dark' : 'light');
      host.innerHTML = '';
      this.sky = this._el('canvas', 'as-sky', host);
      this.sky.setAttribute('aria-hidden', 'true');
      this.canvas = this._el('canvas', 'as-globe', host);
      this.canvas.tabIndex = 0;
      this.canvas.setAttribute('role', 'application');
      this.canvas.setAttribute('aria-label', '头像星球：拖动旋转，滚轮缩放，空格暂停，方向键转动');
      this.ctx = this.canvas.getContext('2d');
      this.skyCtx = this.sky.getContext('2d');

      this.tooltip = this._el('div', 'as-tip', host);
      this.tooltip.hidden = true;

      if (this.chrome.search) {
        this.search = this._el('div', 'as-search', host);
        this.search.innerHTML =
          '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="10.5" cy="10.5" r="7.2"/><path d="m16 16 5 5"/></svg>' +
          '<input class="as-input" type="search" autocomplete="off" spellcheck="false" aria-label="' + this.labels.search + '">' +
          '<kbd>/</kbd>' +
          '<button class="as-clear" type="button" aria-label="关闭搜索">&times;</button>';
        this.input = this.search.querySelector('.as-input');
        this.input.placeholder = this.labels.search;
        this.results = this._el('div', 'as-results', host);
        this.results.hidden = true;
      }

      if (this.chrome.dock) {
        this.dock = this._el('div', 'as-dock', host);
        this.dock.innerHTML =
          '<button class="as-btn as-round" data-act="play" type="button"></button>' +
          '<div class="as-group">' +
          '<button class="as-btn as-ico" data-act="out" type="button" aria-label="' + this.labels.zoomOut + '"><svg viewBox="0 0 24 24"><path d="M5 12h14"/></svg></button>' +
          '<button class="as-btn as-ico" data-act="in" type="button" aria-label="' + this.labels.zoomIn + '"><svg viewBox="0 0 24 24"><path d="M5 12h14M12 5v14"/></svg></button>' +
          '<span class="as-scale" aria-hidden="true">1.0×</span>' +
          '<button class="as-btn as-ico" data-act="reset" type="button" aria-label="' + this.labels.reset + '"><svg viewBox="0 0 24 24"><path d="M4.5 9a8 8 0 1 1 .3 7M4 4v5.5h5.5"/></svg></button>' +
          '<button class="as-btn as-ico" data-act="save" type="button" aria-label="' + this.labels.save + '"><svg viewBox="0 0 24 24"><path d="M12 3v12m-5-5 5 5 5-5M4 15v4a1.5 1.5 0 0 0 1.5 1.5h13A1.5 1.5 0 0 0 20 19v-4"/></svg></button>' +
          '</div>';
        this.scaleLabel = this.dock.querySelector('.as-scale');
        this.playBtn = this.dock.querySelector('[data-act="play"]');
      }

      if (this.chrome.hint) {
        this.hint = this._el('div', 'as-hint', host);
        this.hint.textContent = this.labels.hint;
      }

      if (this.chrome.detail) {
        this.card = this._el('aside', 'as-card', host);
        this.card.innerHTML =
          '<button class="as-btn as-ico as-dismiss" type="button" aria-label="关闭"><svg viewBox="0 0 24 24"><path d="m6 6 12 12M6 18 18 6"/></svg></button>' +
          '<canvas class="as-portrait" width="192" height="192"></canvas>' +
          '<div class="as-who"><b></b><small></small></div>' +
          '<div class="as-facts"><span><b class="as-v"></b><i></i></span><span><b class="as-g"></b><i></i></span></div>' +
          '<a class="as-link" target="_blank" rel="noopener noreferrer"><span>' + this.labels.visit + '</span><svg viewBox="0 0 24 24"><path d="M6 18 18 6M7 6h11v11"/></svg></a>';
        this.card.hidden = true;
      }

      this.toast = this._el('div', 'as-toast', host);
      this.toast.hidden = true;
      this.live = this._el('div', 'as-live', host);
      this.live.setAttribute('aria-live', 'polite');
      this.sr = this._el('div', 'as-sr', host);
    }

    /* ── 事件 ── */
    _bind() {
      const c = this.canvas;
      const toLocal = e => {
        const b = c.getBoundingClientRect();
        return { x: e.clientX - b.left, y: e.clientY - b.top };
      };

      c.addEventListener('pointerdown', e => {
        if (this._recording || e.button !== 0) return;
        const p = toLocal(e);
        this._fingers.set(e.pointerId, p);
        c.setPointerCapture(e.pointerId);
        this.moved = this._fingers.size > 1;
        this.origin = [p.x, p.y];
        this.velocity = [0, 0];
        this.lastMove = performance.now();
        this.downPoint = this._pick(p.x, p.y);
        this._hideTip();
        c.style.cursor = 'grabbing';
      });

      c.addEventListener('pointermove', e => {
        const p = toLocal(e);
        const old = this._fingers.get(e.pointerId);
        if (!old) {
          // 选中某人后不再弹悬停提示，画面留给详情卡
          if (this._fingers.size || e.pointerType === 'touch' || this.focus || this.selected) return;
          const hit = this._pick(p.x, p.y);
          if (!hit) {
            if (this.hot) this._hideTip();
            return;
          }
          if (this.hot !== hit) { this.hot = hit; this._showTip(hit, p.x, p.y); this.dirty = true; }
          else this._moveTip(p.x, p.y);
          c.style.cursor = 'pointer';
          if (this.opts.onHover) this.opts.onHover(hit, e);
          return;
        }
        if (this._fingers.size >= 2) {
          const [a, b] = [...this._fingers.values()];
          const before = Math.max(1, Math.hypot(a.x - b.x, a.y - b.y));
          this._fingers.set(e.pointerId, p);
          const [a2, b2] = [...this._fingers.values()];
          const after = Math.max(1, Math.hypot(a2.x - b2.x, a2.y - b2.y));
          this.setZoom(this.zoom * after / before);
          this.velocity = [0, 0];
          return;
        }
        if (!this.moved && Math.hypot(p.x - this.origin[0], p.y - this.origin[1]) < 4) return;
        if (!this.moved || this.selected) this.clear();
        this.moved = true;
        const now = performance.now();
        const dt = clamp((now - this.lastMove) / 1000, 0.01, 0.08);
        const dx = (p.x - old.x) / (this.R * this.zoom);
        const dy = (p.y - old.y) / (this.R * this.zoom);
        this.rotate(dx, dy);
        this.velocity = [dx, dy].map((d, i) => clamp(this.velocity[i] * 0.35 + 0.65 * d / dt, -5, 5));
        this.lastMove = now;
        this._fingers.set(e.pointerId, p);
      });

      const end = e => {
        if (!this._fingers.delete(e.pointerId) || this._fingers.size) return;
        const now = performance.now();
        c.style.cursor = 'grab';
        if (!this.moved) {
          if (this.downPoint) this.focusItem(this.downPoint.id);
          else this.clear();
        } else if (now - this.lastMove > 85) {
          this.velocity = [0, 0];
          this.freeze = now + 1250;
        } else {
          // 松手时仍在快速滑动：保留惯性，但先冻结自动旋转 1.2s，避免马上被带走
          this.freeze = Math.max(this.freeze || 0, now + 1200);
        }
      };
      c.addEventListener('pointerup', end);
      c.addEventListener('pointercancel', e => { if (this._fingers.delete(e.pointerId)) { this.velocity = [0, 0]; this._hideTip(); } });
      c.addEventListener('pointerleave', () => this._hideTip());
      c.addEventListener('wheel', e => {
        e.preventDefault();
        if (this._recording) return;
        const step = clamp(-e.deltaY * (e.deltaMode ? 0.055 : 0.0018), -0.36, 0.36);
        this.setZoom(this.zoom * Math.exp(step));
      }, { passive: false });

      c.addEventListener('keydown', e => {
        if (this._recording || e.altKey || e.ctrlKey || e.metaKey) return;
        const step = 0.14;
        const map = { ArrowRight: [step, 0], ArrowLeft: [-step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
        if (map[e.key]) {
          e.preventDefault();
          this.velocity = [0, 0];
          this.freeze = performance.now() + 1500;
          this.rotate(map[e.key][0], map[e.key][1]);
        } else if (e.key === ' ') {
          e.preventDefault();
          this.play(!this.run);
        } else if (e.key === '+' || e.key === '=') this.setZoom(this.zoom * 1.2);
        else if (e.key === '-') this.setZoom(this.zoom / 1.2);
        else if (e.key === 'Escape') this.clear();
      });

      if (this.dock) {
        this.dock.addEventListener('click', e => {
          const b = e.target.closest('[data-act]');
          if (!b) return;
          const act = b.dataset.act;
          if (act === 'play') this.play(!this.run);
          else if (act === 'in') this.setZoom(this.zoom * 1.24);
          else if (act === 'out') this.setZoom(this.zoom / 1.24);
          else if (act === 'reset') this.reset();
          else if (act === 'save') this.exportPNG();
        });
      }

      if (this.card) {
        this.card.querySelector('.as-dismiss').addEventListener('click', () => this.clear());
      }

      if (this.search) {
        const s = this.search;
        s.addEventListener('click', e => {
          if (!this._searchOpen && e.target.closest('.as-clear') === null) this._openSearch();
        });
        this.input.addEventListener('input', () => this._search());
        this.input.addEventListener('focus', () => this._openSearch());
        this.search.querySelector('.as-clear').addEventListener('click', e => {
          e.stopPropagation();
          this._closeSearch();
        });
        document.addEventListener('pointerdown', e => {
          if (this.search && !this.search.contains(e.target) && !this.results.contains(e.target)) this._closeSearch();
        });
        document.addEventListener('keydown', e => {
          if (e.isComposing) return;
          if (e.key === 'Escape' && this._searchOpen) { this._closeSearch(); return; }
          if (e.target === this.input) {
            if (e.key === 'Enter' && this._matches[this._matchIndex]) this.focusItem(this._matches[this._matchIndex].id);
            if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
              e.preventDefault();
              this._moveMatch(e.key === 'ArrowDown' ? 1 : -1);
            }
            return;
          }
          if (e.altKey || e.ctrlKey || e.metaKey) return;
          if (e.key === '/' && this.chrome.search) {
            e.preventDefault();
            this._openSearch();
            this.input.focus();
          }
        });
      }

      this._onVis = () => { this.dirty = true; };
      document.addEventListener('visibilitychange', this._onVis);
      this._onResize = () => this._resize();
      if ('ResizeObserver' in window) {
        this._resizeObserver = new ResizeObserver(this._onResize);
        this._resizeObserver.observe(this.host);
      }
      window.addEventListener('resize', this._onResize);
    }

    /* ── 数据 ── */
    async load(url, fetchOptions) {
      this.host.setAttribute('aria-busy', 'true');
      try {
        const res = await fetch(url, Object.assign({ credentials: 'same-origin' }, fetchOptions || {}));
        if (!res.ok) throw new Error('HTTP ' + res.status);
        this.setItems(await res.json());
      } catch (err) {
        this.toast.textContent = '数据加载失败：' + err.message;
        this.toast.hidden = false;
        this.host.dispatchEvent(new CustomEvent('sphere:error', { detail: err }));
      } finally {
        this.host.removeAttribute('aria-busy');
      }
    }

    setItems(raw) {
      if (this._recording) return this;
      this.all = normalize(raw, this.opts);
      const counts = new Map();
      this.all.forEach(p => counts.set(p.group, (counts.get(p.group) || 0) + 1));
      this.groups = [...counts.entries()].sort((a, b) => b[1] - a[1]).map(([k]) => k);
      if (this.groups.length === 1 && this.groups[0] === 'default') this.groups = [];
      this.groupColor = new Map();
      this.groupRing = new Map();
      this.groups.forEach((g, i) => {
        const c = this.theme.groups[i % this.theme.groups.length];
        this.groupColor.set(g, c);
        this.groupRing.set(g, mixHex(c, '#fffdf9', 0.22));
      });
      this.filter(this.filterKey, true);
      this._renderSr();
      return this;
    }

    filter(key, silent) {
      if (this._recording) return this;
      this.filterKey = key && (key === 'all' || this.groups.includes(key)) ? key : 'all';
      this.view = this._layout(
        this.all.filter(p => this.filterKey === 'all' || p.group === this.filterKey)
      );
      this.clear();
      this.reset(true);
      this._syncChrome();
      if (!silent) {
        if (this.opts.onFilter) this.opts.onFilter(this.filterKey, this.stats());
        this.host.dispatchEvent(new CustomEvent('sphere:filter', { detail: { key: this.filterKey, stats: this.stats() } }));
      }
      this.dirty = true;
      return this;
    }

    stats() {
      const groups = {};
      this.all.forEach(p => {
        const g = (groups[p.group] = groups[p.group] || { count: 0, value: 0 });
        g.count += 1; g.value += p.value;
      });
      return {
        count: this.view.length,
        total: this.view.reduce((s, p) => s + p.value, 0),
        all: this.all.length,
        groups,
      };
    }

    // 球面布点 + 高权重优先占据正面格位
    _layout(items) {
      const n = items.length;
      const pts = fibonacci(n);
      // 全部按斐波那契球面均匀布点；同时用与 n 互质的步长把名次顺序打散，
      // 否则前 10/20 名（items 已按分数排序）会全部落在最前面的极点附近，标签/头部账号又挤成一团。
      let stride = Math.max(1, Math.round(n * 0.6180339887));
      const gcd = (a, b) => { while (b) { const t = a % b; a = b; b = t; } return a; };
      while (stride > 1 && gcd(stride, n) !== 1) stride--;
      return items.map((p, i) => {
        const slot = n > 1 ? (i * stride) % n : 0;
        return Object.assign(p, { xyz: pts[slot], slot: slot });
      });
    }

    _initial(n) {
      return qMul(qAxis(0, 1, 0, n <= 3 ? 0 : 0.19), [0, 0, 0, 1]);
    }

    _renderSr() {
      const list = document.createElement('ul');
      this.all.forEach(p => {
        const li = document.createElement('li');
        const b = document.createElement('button');
        b.type = 'button';
        b.textContent = p.name + (p.handle ? ' @' + p.handle : '') + ' · ' + p.value;
        b.addEventListener('click', () => this.focusItem(p.id));
        li.appendChild(b);
        list.appendChild(li);
      });
      this.sr.innerHTML = '';
      this.sr.appendChild(list);
    }

    /* ── 尺寸 ── */
    _resize() {
      const host = this.host;
      const w = host.clientWidth || 640;
      const h = host.clientHeight || 640;
      const st = getComputedStyle(host);
      const shift = parseFloat(st.getPropertyValue('--as-cx')) || 50;
      const lift = parseFloat(st.getPropertyValue('--as-cy')) || 50;
      this.W = w; this.H = h;
      this.cx = w * (shift / 100);
      this.cy = h * (lift / 100);
      this.R = Math.max(48, Math.min(w, h) * (parseFloat(st.getPropertyValue('--as-r')) || 0.4));
      this.dpr = Math.min(2.5, window.devicePixelRatio || 1);
      for (const cv of [this.canvas, this.sky]) {
        cv.width = Math.round(w * this.dpr);
        cv.height = Math.round(h * this.dpr);
        cv.style.width = w + 'px';
        cv.style.height = h + 'px';
        cv.getContext('2d').setTransform(this.dpr, 0, 0, this.dpr, 0, 0);
      }
      this._paintSky();
      this.dirty = true;
    }

    /* ── 球体本体（缓存纹理，缩放只做一次 drawImage）── */
    _ballTexture() {
      const S = 1024, r = 400, c = document.createElement('canvas');
      c.width = c.height = S;
      const g = c.getContext('2d');
      const x = S / 2, y = S / 2;
      // 球体（不画外层落影）
      const ground = g.createRadialGradient(x - r * 0.30, y - r * 0.48, 0, x - r * 0.08, y - r * 0.16, r * 1.26);
      ground.addColorStop(0, this.theme.ballHi);
      ground.addColorStop(0.46, this.theme.ballMid);
      ground.addColorStop(0.86, this.theme.ballLo);
      ground.addColorStop(1, this.theme.ballLo);
      g.fillStyle = ground;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      // 边缘光 + 细描边
      const rim = g.createRadialGradient(x, y, 0, x, y, r);
      rim.addColorStop(0, 'rgba(255,255,255,0)');
      rim.addColorStop(0.80, 'rgba(255,255,255,0)');
      rim.addColorStop(0.965, 'rgba(201,100,66,.05)');
      rim.addColorStop(1, 'rgba(201,100,66,.20)');
      g.fillStyle = rim;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.fill();
      g.strokeStyle = this.theme.ballRim;
      g.lineWidth = 1.2;
      g.beginPath();
      g.arc(x, y, r, 0, TAU);
      g.stroke();
      return { canvas: c, box: S, r };
    }
    _paintSky() {
      if (!this.skyCtx) return;
      const ctx = this.skyCtx;
      ctx.clearRect(0, 0, this.W, this.H);
      const r = this.R * this.zoom;
      let useGL = false;
      try { useGL = this._ensureGL() && !this._glLost && !this._glFail; } catch (e) { useGL = false; }
      if (useGL) return; // 不要外层光晕、阴影或旧球体贴图：只保留 WebGL 球体本身
      if (!this._ball) this._ball = this._ballTexture();
      const k = r / this._ball.r;
      const size = this._ball.box * k;
      ctx.drawImage(this._ball.canvas, this.cx - size / 2, this.cy - size / 2, size, size);
    }

    /* ═══ 真·三维球面：WebGL 网格贴图 ═══
       每个头像是贴在球面上的曲面贴片（切平面 UV → 球面方向），带透视、球面光照与深度遮挡；
       WebGL 不可用或贴图跨域失败时，_render 会自动回退到 Canvas 2D 路径。 */
    _ensureGL() {
      if (this._gl) return !this._glLost;
      if (this._glFail) return false;
      try {
        const cv = document.createElement('canvas');
        // 这个 WebGL 画布直接作为可见的 DOM 图层（不再每帧整屏 drawImage 拷贝到 2D 主画布）
        cv.className = 'as-gl';
        cv.setAttribute('aria-hidden', 'true');
        cv.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;pointer-events:none;z-index:0;display:none;';
        const opt = { alpha: true, antialias: true, depth: true, premultipliedAlpha: true, preserveDrawingBuffer: true };
        const gl = cv.getContext('webgl', opt) || cv.getContext('experimental-webgl', opt);
        if (!gl) { this._glFail = true; return false; }
        const vs = [
          'attribute vec3 aPos;',
          'attribute vec3 aNormal;',
          'attribute vec2 aUV;',
          'uniform mat3 uRot;',
          'uniform vec2 uSize;',
          'uniform vec2 uCenter;',
          'uniform float uRadius;',
          'uniform float uPersp;',
          'varying vec3 vN;',
          'varying vec2 vUV;',
          'void main() {',
          '  vec3 v = uRot * aPos;',
          '  float pf = (uPersp - 1.0) / (uPersp - v.z);',
          '  vec2 scr = uCenter + vec2(v.x, -v.y) * uRadius * pf;',
          '  gl_Position = vec4(scr.x / uSize.x * 2.0 - 1.0, 1.0 - scr.y / uSize.y * 2.0, -v.z * 0.9, 1.0);',
          '  vN = uRot * aNormal;',
          '  vUV = aUV;',
          '}'
        ].join('\n');
        const fs = [
          'precision mediump float;',
          'uniform sampler2D uTex;',
          'uniform float uMode;',
          'uniform vec3 uHi;',
          'uniform vec3 uMid;',
          'uniform vec3 uLo;',
          'uniform vec3 uRim;',
          'uniform vec3 uLight;',
          'varying vec3 vN;',
          'varying vec2 vUV;',
          'void main() {',
          '  vec3 N = normalize(vN);',
          '  float nl = dot(N, uLight);',
          '  float diff = clamp(nl * 0.5 + 0.5, 0.0, 1.0);',
          '  if (uMode < 0.5) {',
          '    vec3 col = mix(uLo, uMid, smoothstep(0.0, 0.55, diff));',
          '    col = mix(col, uHi, smoothstep(0.5, 1.0, diff));',
          '    float rim = pow(1.0 - clamp(N.z, 0.0, 1.0), 2.6);',
          '    col = mix(col, uRim, rim * 0.62);',
          '    vec3 H = normalize(uLight + vec3(0.0, 0.0, 1.0));',
          '    float sp = pow(max(dot(N, H), 0.0), 30.0);',
          '    col += vec3(0.16, 0.13, 0.09) * sp;',
          '    gl_FragColor = vec4(col, 1.0);',
          '  } else {',
          '    vec4 tex = texture2D(uTex, vUV);',
          '    if (tex.a < 0.01) discard;',
          '    float lit = mix(0.58, 1.05, smoothstep(0.08, 0.95, diff));',
          '    float facing = clamp(N.z, 0.0, 1.0);',
          '    lit *= mix(0.60, 1.0, pow(facing, 0.55));',
          '    gl_FragColor = vec4(tex.rgb * lit, tex.a);',
          '  }',
          '}'
        ].join('\n');
        const compile = (type, src) => {
          const sh = gl.createShader(type);
          gl.shaderSource(sh, src);
          gl.compileShader(sh);
          if (!gl.getShaderParameter(sh, gl.COMPILE_STATUS)) throw new Error(gl.getShaderInfoLog(sh) || 'shader');
          return sh;
        };
        const prog = gl.createProgram();
        gl.attachShader(prog, compile(gl.VERTEX_SHADER, vs));
        gl.attachShader(prog, compile(gl.FRAGMENT_SHADER, fs));
        gl.linkProgram(prog);
        if (!gl.getProgramParameter(prog, gl.LINK_STATUS)) throw new Error(gl.getProgramInfoLog(prog) || 'link');
        gl.useProgram(prog);
        const loc = { pos: gl.getAttribLocation(prog, 'aPos'), nor: gl.getAttribLocation(prog, 'aNormal'), uv: gl.getAttribLocation(prog, 'aUV') };
        const uni = {};
        ['uRot', 'uSize', 'uCenter', 'uRadius', 'uPersp', 'uTex', 'uMode', 'uHi', 'uMid', 'uLo', 'uRim', 'uLight'].forEach(n => { uni[n] = gl.getUniformLocation(prog, n); });
        this._gl = gl; this._glProg = prog; this._glLoc = loc; this._glUni = uni; this._glCanvas = cv;
        if (this.host) {
          if (this.canvas && this.canvas.parentNode === this.host) this.host.insertBefore(cv, this.canvas);
          else this.host.appendChild(cv);
        }
        this._glTexMap = new WeakMap(); this._glLost = false;

        // 球体经纬网格
        const RINGS = 26, SEGS = 48;
        const vb = [], ib = [];
        for (let i = 0; i <= RINGS; i++) {
          const th = Math.PI * i / RINGS, st = Math.sin(th), ct = Math.cos(th);
          for (let j = 0; j <= SEGS; j++) {
            const ph = TAU * j / SEGS;
            const x = st * Math.cos(ph), y = ct, z = st * Math.sin(ph);
            vb.push(x, y, z, x, y, z, 0, 0);
          }
        }
        for (let i = 0; i < RINGS; i++) for (let j = 0; j < SEGS; j++) {
          const a = i * (SEGS + 1) + j, b2 = a + SEGS + 1;
          ib.push(a, b2, a + 1, a + 1, b2, b2 + 1);
        }
        this._glBodyI = new Uint16Array(ib);
        this._glBodyBuf = gl.createBuffer();
        gl.bindBuffer(gl.ARRAY_BUFFER, this._glBodyBuf);
        gl.bufferData(gl.ARRAY_BUFFER, new Float32Array(vb), gl.STATIC_DRAW);
        this._glBodyIdx = gl.createBuffer();
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this._glBodyIdx);
        gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, this._glBodyI, gl.STATIC_DRAW);

        // 头像贴片索引缓存：网格密度 G 每帧按头像屏幕半径自适应（见 _drawGLSphere），按 G 缓存索引缓冲
        this._glIdxCache = {};
        this._glIdxFor = (G) => {
          if (this._glIdxCache[G]) return this._glIdxCache[G];
          const pidx = [];
          for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
            const a = i * (G + 1) + j, b2 = a + G + 1;
            pidx.push(a, b2, a + 1, a + 1, b2, b2 + 1);
          }
          const buf = gl.createBuffer();
          gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
          gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, new Uint16Array(pidx), gl.STATIC_DRAW);
          const o = { buf: buf, count: G * G * 6 };
          this._glIdxCache[G] = o;
          return o;
        };
        this._glVerts = new Float32Array(0);
        this._glDyn = gl.createBuffer();
        this._glBatchCache = {};
        this._glAtlas = null;
        this._glAtlasTex = null;
        this._glMaxTex = 0;
        this._atlasDirty = true;

        gl.pixelStorei(gl.UNPACK_FLIP_Y_WEBGL, true);
        gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, true);
        cv.addEventListener('webglcontextlost', (e) => { e.preventDefault(); this._glLost = true; this.dirty = true; }, false);
        cv.addEventListener('webglcontextrestored', () => { this._gl = null; this._glFail = false; this._glLost = false; this.dirty = true; }, false);
        return true;
      } catch (err) {
        this._gl = null; this._glFail = true; return false;
      }
    }

    _glTexFor(sprite) {
      if (!sprite) return null;
      const gl = this._gl;
      try {
        let tex = this._glTexMap.get(sprite);
        if (tex) return tex;
        tex = gl.createTexture();
        gl.bindTexture(gl.TEXTURE_2D, tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, sprite);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
        gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        this._glTexMap.set(sprite, tex);
        return tex;
      } catch (e) { return null; }
    }

    _glDropSprite(sprite) {
      try {
        if (this._gl && sprite && this._glTexMap) {
          const t = this._glTexMap.get(sprite);
          if (t) { this._gl.deleteTexture(t); this._glTexMap.delete(sprite); }
        }
      } catch (e) { /* 忽略 */ }
    }

    // 所有头像共用一个索引缓冲：把 n 个头像的局部网格索引拼在一起，一次 drawElements 画完
    _glBatchIdxFor(G, count) {
      const key = G + ':' + count;
      const cache = this._glBatchCache || (this._glBatchCache = {});
      if (cache[key]) return cache[key];
      const gl = this._gl;
      const V = (G + 1) * (G + 1);
      const per = G * G * 6;
      const arr = new Uint16Array(count * per);
      let k = 0;
      for (let pi = 0; pi < count; pi++) {
        const baseV = pi * V;
        for (let i = 0; i < G; i++) for (let j = 0; j < G; j++) {
          const a = i * (G + 1) + j, b2 = a + G + 1;
          arr[k++] = baseV + a; arr[k++] = baseV + b2; arr[k++] = baseV + a + 1;
          arr[k++] = baseV + a + 1; arr[k++] = baseV + b2; arr[k++] = baseV + b2 + 1;
        }
      }
      const buf = gl.createBuffer();
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, buf);
      gl.bufferData(gl.ELEMENT_ARRAY_BUFFER, arr, gl.STATIC_DRAW);
      const o = { buf: buf, count: arr.length };
      cache[key] = o;
      return o;
    }

    _hideGLLayer() {
      this._glLayerOn = false;
      if (this._glCanvas && this._glCanvas.style.display !== 'none') this._glCanvas.style.display = 'none';
    }

    // 头像图集：把当前视图全部头像拼到一张 canvas 纹理里；头像陆续到达时最多每 140ms 重传一次整图
    _glAtlasEnsure(theme, cell, cols, rows) {
      const gl = this._gl;
      const side = cols * cell;
      let A = this._glAtlas;
      if (!A || A.cell !== cell || A.cols !== cols || A.rows !== rows || A.view !== this.view) {
        if (!this._glAtlasTex) {
          this._glAtlasTex = gl.createTexture();
          gl.bindTexture(gl.TEXTURE_2D, this._glAtlasTex);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
          gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
        }
        const canvas = (A && A.canvas) ? A.canvas : document.createElement('canvas');
        canvas.width = side; canvas.height = side;
        A = this._glAtlas = {
          canvas: canvas, ctx: canvas.getContext('2d'), tex: this._glAtlasTex,
          cell: cell, cols: cols, rows: rows, side: side, view: this.view,
          slots: new Map(), builtAt: 0, themeRef: null
        };
        for (let i = 0; i < this.view.length; i++) A.slots.set(this.view[i], i);
        this._atlasDirty = true;
      }
      const changedTheme = theme !== A.themeRef;
      if ((this._atlasDirty || changedTheme) && (!A.builtAt || changedTheme || performance.now() - A.builtAt > 140)) {
        const ac = A.ctx;
        ac.clearRect(0, 0, side, side);
        for (let i = 0; i < this.view.length; i++) {
          const p = this.view[i];
          const tile = p.sprite && p.sprite[0];
          if (!tile) continue;
          const x = (i % cols) * cell, y = ((i / cols) | 0) * cell;
          ac.drawImage(tile, x, y, cell, cell);
        }
        gl.bindTexture(gl.TEXTURE_2D, A.tex);
        gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, gl.RGBA, gl.UNSIGNED_BYTE, A.canvas);
        A.builtAt = performance.now();
        A.themeRef = theme;
        this._atlasDirty = false;
      }
      return A;
    }

    _drawGLSphere(r, q, base, peak, D) {
      const gl = this._gl, cv = this._glCanvas;
      if (!gl || gl.isContextLost()) return false;
      const dpr = this.dpr || 1;
      const W = this.W, H = this.H;
      const bw = Math.max(2, Math.round(W * dpr)), bh = Math.max(2, Math.round(H * dpr));
      if (cv.width !== bw || cv.height !== bh) { cv.width = bw; cv.height = bh; }
      gl.viewport(0, 0, bw, bh);
      gl.clearColor(0, 0, 0, 0);
      gl.clearDepth(1);
      gl.depthMask(true);
      gl.clear(gl.COLOR_BUFFER_BIT | gl.DEPTH_BUFFER_BIT);
      gl.enable(gl.DEPTH_TEST);
      gl.depthFunc(gl.LEQUAL);
      gl.enable(gl.BLEND);
      gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);
      gl.disable(gl.CULL_FACE);
      gl.useProgram(this._glProg);
      const loc = this._glLoc, uni = this._glUni;
      const x = q[0], y = q[1], z = q[2], w = q[3];
      const m00 = 1 - 2 * (y * y + z * z), m01 = 2 * (x * y - z * w), m02 = 2 * (x * z + y * w);
      const m10 = 2 * (x * y + z * w), m11 = 1 - 2 * (x * x + z * z), m12 = 2 * (y * z - x * w);
      const m20 = 2 * (x * z - y * w), m21 = 2 * (y * z + x * w), m22 = 1 - 2 * (x * x + y * y);
      if (!this._glRotM) this._glRotM = new Float32Array(9);
      const RM = this._glRotM;
      RM[0] = m00; RM[1] = m10; RM[2] = m20; RM[3] = m01; RM[4] = m11; RM[5] = m21; RM[6] = m02; RM[7] = m12; RM[8] = m22;
      gl.uniformMatrix3fv(uni.uRot, false, RM);
      // 让透视后的球体轮廓半径正好等于 r：轮廓点 z=1/D，投影系数 = (D-1)/(D-z)，需把绘制半径放大 sqrt((D+1)/(D-1))
      const Rg = r * Math.sqrt((D + 1) / (D - 1));
      gl.uniform2f(uni.uSize, bw, bh);
      gl.uniform2f(uni.uCenter, this.cx * dpr, this.cy * dpr);
      gl.uniform1f(uni.uRadius, Rg * dpr);
      gl.uniform1f(uni.uPersp, D);
      gl.uniform3f(uni.uLight, -0.42, 0.62, 0.66);
      const th = this.theme;
      const rgb = (s, d) => hexToRgb01(s) || d;
      gl.uniform3fv(uni.uHi, rgb(th.ballHi, [0.99, 0.98, 0.95]));
      gl.uniform3fv(uni.uMid, rgb(th.ballMid, [0.93, 0.90, 0.84]));
      gl.uniform3fv(uni.uLo, rgb(th.ballLo, [0.83, 0.79, 0.71]));
      gl.uniform3fv(uni.uRim, rgb(th.ballRim, [0.75, 0.71, 0.62]));
      gl.uniform1i(uni.uTex, 0);
      gl.activeTexture(gl.TEXTURE0);
      const bindAttr = (buf, off) => {
        gl.bindBuffer(gl.ARRAY_BUFFER, buf);
        gl.enableVertexAttribArray(loc.pos); gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 32, off + 0);
        gl.enableVertexAttribArray(loc.nor); gl.vertexAttribPointer(loc.nor, 3, gl.FLOAT, false, 32, off + 12);
        gl.enableVertexAttribArray(loc.uv); gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, 32, off + 24);
      };
      // 球体本体（模型空间 → 四元数旋转）
      gl.uniform1f(uni.uMode, 0);
      bindAttr(this._glBodyBuf, 0);
      gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, this._glBodyIdx);
      gl.drawElements(gl.TRIANGLES, this._glBodyI.length, gl.UNSIGNED_SHORT, 0);

      // 头像曲面贴片：视图空间生成，切线基与屏幕竖直方向对齐 → 头像永远正立、正对镜头
      // 全部头像合并到一张图集纹理 + 一个批量索引缓冲：192 个头像从 192 次 draw call/纹理绑定降为 1 次。
      const th2 = this.theme;
      const avgRadius = r * base; // CSS px
      const dprNow = dpr || 1;
      // 图集单元分辨率：>= 屏幕显示直径的 1.35 倍，保证画质不降（小头像也用足够像素，避免糊）
      const cellWant = Math.max(96, Math.min(164, Math.round(avgRadius * 2 * dprNow * 1.35 / 8) * 8));
      const cols = Math.max(1, Math.ceil(Math.sqrt(this.view.length)));
      const rows = Math.max(1, Math.ceil(this.view.length / cols));
      let cell = cellWant;
      const maxTex = this._glMaxTex || (this._glMaxTex = gl.getParameter(gl.MAX_TEXTURE_SIZE) || 2048);
      while (cols * cell > maxTex && cell > 48) cell -= 8;
      if (cols * cell > maxTex) return false; // 极端超大画布/人数：回退 2D 画法
      const atlas = this._glAtlasEnsure(th2, cell, cols, rows);
      if (!atlas) return false;

      const items = [];
      const patches = [];
      for (const p of this.view) {
        if (!p.sprite || !p.xyz) continue;
        const vv = qRot(p.xyz, q);
        if (vv[2] < -0.35) continue; // 完全在背面，省一点计算
        items.push(p);
        patches.push(vv);
      }
      // 自适应曲面细分：头像越大网格越细。24 人（半径约 68px）→ 10×10（与原先一致）；
      // 192 人（约 24px）→ 4×4 肉眼无差别，但顶点/三角形/上传量降到约 1/6。
      let G = Math.max(4, Math.min(10, Math.round(avgRadius / 7)));
      while (G > 3 && items.length * (G + 1) * (G + 1) > 65535) G--; // Uint16 索引上限
      this._lastGLG = G; this._lastGLItems = this.view.length;
      const V = (G + 1) * (G + 1), per = V * 8;
      const needFloats = Math.max(1, items.length) * per;
      const buf = new Float32Array(needFloats);
      for (let pi = 0; pi < items.length; pi++) {
        const p = items[pi];
        const vv = patches[pi];
        const slot = atlas.slots.get(p) || 0;
        const ac = slot % cols, ar = (slot / cols) | 0;
        const f = (this.opts.sizeMode === 'weight' && peak > 1) ? 0.80 + 0.34 * Math.sqrt((p.value - 1) / (peak - 1)) : 1;
        const sPx = r * base * f * this._introScale(p);
        // 竖直朝上的切线基：e2 为屏幕 up 在切平面的投影，e1 = e2 × v（向右）
        const up = Math.abs(vv[1]) > 0.985 ? [0, 0, -1] : [0, 1, 0];
        const vu = vv[0] * up[0] + vv[1] * up[1] + vv[2] * up[2];
        let e2 = [up[0] - vv[0] * vu, up[1] - vv[1] * vu, up[2] - vv[2] * vu];
        const l2 = Math.hypot(e2[0], e2[1], e2[2]) || 1;
        e2 = [e2[0] / l2, e2[1] / l2, e2[2] / l2];
        let e1 = [e2[1] * vv[2] - e2[2] * vv[1], e2[2] * vv[0] - e2[0] * vv[2], e2[0] * vv[1] - e2[1] * vv[0]];
        const l1 = Math.hypot(e1[0], e1[1], e1[2]) || 1;
        e1 = [e1[0] / l1, e1[1] / l1, e1[2] / l1];
        const alpha = Math.atan(Math.max(0.00005, sPx / Rg));
        const tanA = Math.tan(alpha);
        let k = pi * per;
        for (let i = 0; i <= G; i++) {
          const t = i / G * 2 - 1;
          const tt = tanA * t;
          for (let j = 0; j <= G; j++) {
            const sv = j / G * 2 - 1;
            const ss = tanA * sv;
            let dx = vv[0] + ss * e1[0] + tt * e2[0];
            let dy = vv[1] + ss * e1[1] + tt * e2[1];
            let dz = vv[2] + ss * e1[2] + tt * e2[2];
            const dl = Math.hypot(dx, dy, dz) || 1;
            dx /= dl; dy /= dl; dz /= dl;
            buf[k++] = dx * 1.006; buf[k++] = dy * 1.006; buf[k++] = dz * 1.006;
            buf[k++] = dx; buf[k++] = dy; buf[k++] = dz;
            // 图集 UV：u 横向按列；v 按 canvas 行号 + 贴图 FLIP_Y 的方向换算（单元顶端 t=+1 对应该行上沿）
            buf[k++] = (ac + (sv * 0.5 + 0.5)) / cols;
            buf[k++] = 1 - (ar + 0.5 - t * 0.5) / rows;
          }
        }
      }
      if (items.length) {
        gl.uniform1f(uni.uMode, 1);
        if (!this._glIdentM) this._glIdentM = new Float32Array([1, 0, 0, 0, 1, 0, 0, 0, 1]);
        gl.uniformMatrix3fv(uni.uRot, false, this._glIdentM);
        const bidx = this._glBatchIdxFor(G, items.length);
        gl.bindBuffer(gl.ARRAY_BUFFER, this._glDyn);
        gl.bufferData(gl.ARRAY_BUFFER, buf, gl.DYNAMIC_DRAW);
        gl.enableVertexAttribArray(loc.pos); gl.vertexAttribPointer(loc.pos, 3, gl.FLOAT, false, 32, 0);
        gl.enableVertexAttribArray(loc.nor); gl.vertexAttribPointer(loc.nor, 3, gl.FLOAT, false, 32, 12);
        gl.enableVertexAttribArray(loc.uv); gl.vertexAttribPointer(loc.uv, 2, gl.FLOAT, false, 32, 24);
        gl.bindBuffer(gl.ELEMENT_ARRAY_BUFFER, bidx.buf);
        gl.bindTexture(gl.TEXTURE_2D, atlas.tex);
        gl.drawElements(gl.TRIANGLES, bidx.count, gl.UNSIGNED_SHORT, 0);
      }
      // 交互路径直接显示 WebGL 图层：主 2D 画布只画标签/悬停/涟漪。
      // 实测整屏 drawImage 拷贝占 _drawGLSphere 的 78%（192 人 DPR2 下 12.2 / 15.6ms，全部标注时 76.7 / 85.5ms），现已完全省掉。
      this._glLayerOn = true;
      if (cv.style.display !== 'block') cv.style.display = 'block';
      return true;
    }

    /* ── 渲染 ── */
    _render() {
      const c = this.ctx;
      if (this.opts.layoutMode === 'rings') { this._hideGLLayer(); this._renderRings(c); return; }
      if (this.opts.layoutMode === 'mosaic') { this._hideGLLayer(); this._renderMosaic(c); return; }
      if (this.opts.layoutMode === 'ranking') { this._hideGLLayer(); this._renderRanking(c); return; }
      if (this.opts.layoutMode === 'bubble') { this._hideGLLayer(); this._renderBubble(c); return; }
      if (this.opts.layoutMode === 'recap') { this._hideGLLayer(); this._renderRecap(c); return; }
      if (this.opts.layoutMode === 'funnel') { this._hideGLLayer(); this._renderFunnel(c); return; }
      if (this.opts.layoutMode === 'bars') { this._hideGLLayer(); this._renderBars(c); return; }
      if (this.opts.layoutMode === 'scatter') { this._hideGLLayer(); this._renderScatter(c); return; }
      if (this.opts.layoutMode === 'treemap') { this._hideGLLayer(); this._renderTreemap(c); return; }
      const r = this.R * this.zoom;
      const q = this.orientation;
      const b = r * 1.42 + 60;
      c.clearRect(this.cx - b, this.cy - b, b * 2, b * 2);

      const n = this.view.length;
      const base = Math.min(n < 3 ? 0.43 : 0.37, 1.544 / Math.sqrt(n));
      const peak = this.view.reduce((m, p) => Math.max(m, p.value), 1);
      const sizeF = p => (this.opts.sizeMode === 'weight' && peak > 1 ? 0.80 + 0.34 * Math.sqrt((p.value - 1) / (peak - 1)) : 1);
      const D = 7.5; // 更接近参考实现的正交观感：球顶/球底头像也能完整可见，不被轮廓切成细条

      // 优先走 WebGL 真三维球面；不可用（无 WebGL / 画布被跨域污染）则回退 Canvas 2D
      let glOk = false;
      if (this._ensureGL()) {
        try { glOk = this._drawGLSphere(r, q, base, peak, D); } catch (err) { glOk = false; }
      }
      if (!glOk) this._hideGLLayer();

      const painted = [];
      if (glOk) {
        for (const p of this.view) {
          if (!p.sprite) continue;
          const v = qRot(p.xyz, q);
          const z = v[2];
          if (z <= 1 / D + 0.002) continue;
          const pfPos = Math.sqrt(D * D - 1) / (D - z);
          const pfR = (D - 1) / (D - z);
          painted.push({
            p, px: this.cx + r * v[0] * pfPos, py: this.cy - r * v[1] * pfPos, z,
            radius: r * base * sizeF(p) * this._introScale(p) * pfR,
            edge: 1, dx: 1, dy: 1, sh: 0
          });
        }
        painted.sort((a, b) => a.z - b.z);
        this.painted = painted;
        if (!this._exportClean) this._drawSphereLabels(c, painted);
      } else {
        for (const p of this.view) {
          if (!p.sprite) continue;
          const v = qRot(p.xyz, q);
          const z = v[2];
          if (z < 0.018) continue;
          const px = this.cx + r * v[0];
          const py = this.cy - r * v[1];
          let radius = r * base * sizeF(p) * this._introScale(p);
          if (radius < 0.4) continue;
          const scale = Math.max(0.01, Math.min(1, (1 - Math.hypot(v[0], v[1])) / base + 0.05));
          const squash = Math.min(z, scale);
          const edge = clamp((scale - 0.08) / 0.30, 0, 1);
          const den = 1 - z * z || 1;
          painted.push({
            p, px, py, z, radius, edge,
            dx: 1 - (1 - squash) * v[0] * v[0] / den,
            dy: 1 - (1 - squash) * v[1] * v[1] / den,
            sh: (1 - squash) * v[0] * v[1] / den
          });
        }
        painted.sort((a, b) => a.z - b.z);
        for (const o of painted) {
          const { p, px, py, z, radius: s, dx, dy, sh, edge } = o;
          c.save();
          c.translate(px, py);
          c.transform(dx, sh, sh, dy, 0, 0);
          c.globalAlpha = clamp(this.theme.far + (1 - this.theme.far) * Math.pow(z, 0.85) * 1.06, 0, 1) * edge;
          const ring = this._ringColor(p, peak);
          if (ring) {
            c.beginPath();
            c.arc(0, 0, s * 1.02, 0, TAU);
            c.strokeStyle = ring;
            c.lineWidth = Math.max(0.9, s * 0.062);
            c.stroke();
          }
          const px2 = s * this.dpr * 2;
          const mip = !px2 || px2 > 102 ? 0 : px2 > 55 ? 1 : px2 > 31 ? 2 : 3;
          c.drawImage(p.sprite[mip], -s, -s, 2 * s, 2 * s);
          c.restore();
        }
        this.painted = painted;
        this._shade(c, r);
        if (!this._exportClean) this._drawSphereLabels(c, painted);
      }

      // 悬停 / 选中的弹性放大（气泡浮起，带投影）
      let enlarged = null;
      for (const o of painted) if (this.hot === o.p || this.selected === o.p) enlarged = o;
      if (enlarged) {
        const { p, px, py, radius } = enlarged;
        const s = Math.max(radius, clamp(radius * (1 + 0.5 * (this.hotScale - 1)), radius, 96));
        c.save();
        c.translate(px, py);
        c.beginPath();
        c.arc(0, 0, s + 2.5, 0, TAU);
        c.fillStyle = this.theme.paper;
        c.shadowColor = 'rgba(60,45,25,.22)';
        c.shadowBlur = 22;
        c.shadowOffsetY = 6;
        c.fill();
        c.shadowBlur = 0;
        c.shadowOffsetY = 0;
        c.drawImage(p.sprite[0], -s, -s, 2 * s, 2 * s);
        c.restore();
      }

      // 点击涟漪
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        const t = (performance.now() - rp.t) / 620;
        if (t >= 1) { this.ripples.splice(i, 1); continue; }
        c.save();
        c.globalAlpha = (1 - t) * 0.55;
        c.strokeStyle = this.theme.accent;
        c.lineWidth = 1.6;
        c.beginPath();
        c.arc(rp.x, rp.y, rp.r * (0.6 + t * 2.4), 0, TAU);
        c.stroke();
        c.restore();
      }
    }

    /* ── 标注：名字 / 分数 / 名次 ── */
    _shortName(s, max) {
      s = String(s || '');
      return s.length > max ? s.slice(0, max - 1) + '…' : s;
    }

    _fitName(s, maxW, fs) {
      s = String(s || '');
      const fk = fs.toFixed(1);
      const key = fk + '\u0001' + s;
      let fullW = _twCache.get(key);
      if (fullW === undefined) {
        fullW = _measureW(s, fs);
        if (_twCache.size > 3000) _twCache.clear();
        _twCache.set(key, fullW);
      }
      if (fullW <= maxW) return s;
      // 需要截断才做二分；先确保共享 ctx 的字体是当前字号（_measureW 会设置）
      _measureW(s, fs);
      const chars = Array.from(s);
      let lo = 1, hi = chars.length;
      while (lo < hi) {
        const mid = Math.ceil((lo + hi) / 2);
        if (_mc2d.measureText(chars.slice(0, mid).join('') + '…').width <= maxW) lo = mid;
        else hi = mid - 1;
      }
      return chars.slice(0, Math.max(1, lo)).join('') + '…';
    }
    _fmtScore(v) {
      v = Number(v) || 0;
      return Math.abs(v - Math.round(v)) < 0.05 ? String(Math.round(v)) : v.toFixed(1);
    }
    _rankMap() {
      const sorted = this.all.slice().sort((a, b) => b.value - a.value);
      const m = new Map();
      sorted.forEach((p, i) => m.set(p, i + 1));
      return m;
    }
    _drawRankBadge(c, x, y, rad, rank, alpha) {
      c.save();
      c.globalAlpha = alpha === undefined ? 1 : alpha;
      c.beginPath();
      c.arc(x, y, rad, 0, TAU);
      c.fillStyle = '#d6866a';
      c.shadowColor = 'rgba(90,60,10,.35)';
      c.shadowBlur = rad * 0.6;
      c.shadowOffsetY = rad * 0.16;
      c.fill();
      c.shadowColor = 'transparent';
      c.shadowBlur = 0;
      c.shadowOffsetY = 0;
      c.lineWidth = Math.max(1, rad * 0.14);
      c.strokeStyle = '#fff7e2';
      c.stroke();
      c.fillStyle = '#3a2606';
      c.font = '700 ' + (rad * 1.22).toFixed(1) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
      c.textAlign = 'center';
      c.textBaseline = 'middle';
      c.fillText(String(rank), x, y + rad * 0.06);
      c.restore();
    }
    _drawSphereLabels(c, front) {
      const o = this.opts;
      if (!o.showLabels && !o.showCounts && !o.showRank) return;
      const theme = this.theme;
      const ranks = this._rankMap();
      // 标注范围完全由显式选项决定，不再隐式截断：
      //   labelLimit = 0 → 全部正面可见头像（严格遵循名字/分数/名次开关）
      //   labelLimit > 0 → 只标分数最高的前 N 名（由页面「标注」下拉显式选择）
      const lim = Math.max(0, Math.floor(Number(this.opts.labelLimit) || 0));
      const allowed = lim > 0 ? new Set(this.view.slice().sort((a, b) => b.value - a.value).slice(0, lim)) : null;
      c.save();
      c.textAlign = 'center';
      c.textBaseline = 'top';
      c.lineJoin = 'round';
      for (const f of front) {
        if (allowed && !allowed.has(f.p)) continue;
        // front/painted 已经只含正面可见头像；极贴近轮廓的头像角度太侧、标签会飞出声球外，按 z 平滑淡出
        const alpha = clamp((f.z - 0.14) / 0.22, 0, 1) * f.edge;
        if (alpha < 0.06) continue;
        const { p, px, py, radius: s } = f;
        const rank = ranks.get(p) || 0;
        if (o.showRank && rank >= 1 && rank <= 3) {
          const bx = px + s * 0.62, by = py - s * 0.62;
          // 徽章不出球：贴边头像的徽章若会落到球外就不画，避免像飘在外面的小球
          if (Math.hypot(bx - this.cx, by - this.cy) <= this.R * this.zoom * 0.94) {
            this._drawRankBadge(c, bx, by, Math.max(8, s * 0.34), rank, alpha);
          }
        }
        let y = py + s + Math.max(4, s * 0.14);
        // 边界保护：底部放不下整块标签就移到头像上方；上下都放不下则跳过，避免文字被舞台裁切
        const estFs = o.showLabels ? clamp(s * 0.34, 7.5, 13) : 0;
        const estFs2 = o.showCounts ? clamp(s * 0.30, 7, 12) : 0;
        const blockH = (estFs ? estFs + 2 : 0) + estFs2;
        if (y + blockH > this.H - 4) y = py - s - Math.max(4, s * 0.14) - blockH;
        if (y < 4) continue;
        if (o.showLabels) {
          // 字号/名字宽度随头像半径缩放：24 人球体约 13px；全部 190+ 人时约 8px 且截断到头像宽度，减少互相压叠
          const fs = clamp(s * 0.34, 7.5, 13);
          const label = this._fitName(p.name || p.handle || '', Math.max(26, s * 2.15), fs);
          c.globalAlpha = alpha;
          c.font = '600 ' + fs.toFixed(1) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
          c.strokeStyle = theme.paper;
          c.lineWidth = Math.max(2.5, fs * 0.34);
          c.strokeText(label, px, y);
          c.fillStyle = theme.dark ? '#f5efe0' : '#2b2417';
          c.fillText(label, px, y);
          y += fs + 2;
        }
        if (o.showCounts) {
          const fs2 = clamp(s * 0.30, 7, 12);
          const txt = this._fmtScore(p.value) + ' 分';
          c.globalAlpha = alpha * 0.95;
          c.font = '600 ' + fs2.toFixed(1) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
          c.strokeStyle = theme.paper;
          c.lineWidth = Math.max(2, fs2 * 0.34);
          c.strokeText(txt, px, y);
          c.fillStyle = theme.accent;
          c.fillText(txt, px, y);
        }
      }
      c.restore();
    }

    /* ── 同心圆环视图（参考 xcircle：你居中，分数越高越靠内） ── */
    _ringCaps(n) {
      if (n <= 8) return [8];
      if (n <= 24) return [8, 16];
      return [9, 16, 25];
    }
    _renderRings(c) {
      const theme = this.theme;
      const w = this.W, h = this.H, cx = this.cx, cy = this.cy;
      c.clearRect(0, 0, w, h);
      c.save();
      c.fillStyle = theme.paper;
      c.fillRect(0, 0, w, h);
      const glow = c.createRadialGradient(cx, cy, 0, cx, cy, Math.min(w, h) * 0.62);
      glow.addColorStop(0, theme.dark ? 'rgba(255,255,255,.07)' : 'rgba(255,255,255,.78)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      c.fillStyle = glow;
      c.fillRect(0, 0, w, h);

      const items = this.view.slice().sort((a, b) => b.value - a.value);
      const n = items.length;
      const caps = this._ringCaps(n);
      const A = Math.min(w, h) * 0.46 * clamp(this.zoom, 0.5, 1.55);
      const fracs = caps.length === 1 ? [0.66] : caps.length === 2 ? [0.42, 0.80] : [0.30, 0.55, 0.80];
      const ranks = this._rankMap();
      const rings = [];
      let cursor = 0;
      let prevSize = Infinity;
      caps.forEach((cap, idx) => {
        const list = items.slice(cursor, cursor + cap);
        cursor += cap;
        const rr = A * fracs[idx];
        const spacing = 2 * Math.PI * rr / Math.max(1, list.length || 1);
        const own = Math.min(spacing * 0.36, rr * 0.24, A * 0.16);
        const size = prevSize === Infinity ? own : Math.min(own, prevSize * 1.02);
        prevSize = size;
        rings.push({ idx, rr, list, size, spacing });
      });

      // 轨道圆环
      for (const ring of rings) {
        c.save();
        c.beginPath();
        c.arc(cx, cy, ring.rr, 0, TAU);
        c.strokeStyle = theme.halo;
        c.lineWidth = Math.max(1, A * 0.004);
        c.stroke();
        c.restore();
      }

      // 中心：你
      const inner = rings[0];
      const ownerR = Math.min(A * 0.16, Math.max(18, inner ? inner.rr - inner.size - 12 : A * 0.3));
      if (this.ownerSprite && this.ownerSprite[0]) {
        c.save();
        c.beginPath();
        c.arc(cx, cy, ownerR + 3, 0, TAU);
        c.fillStyle = theme.accent;
        c.fill();
        c.beginPath();
        c.arc(cx, cy, ownerR + 1.5, 0, TAU);
        c.fillStyle = theme.paper;
        c.fill();
        c.beginPath();
        c.arc(cx, cy, ownerR, 0, TAU);
        c.clip();
        c.drawImage(this.ownerSprite[0], cx - ownerR, cy - ownerR, ownerR * 2, ownerR * 2);
        c.restore();
      } else {
        c.save();
        c.beginPath();
        c.arc(cx, cy, ownerR, 0, TAU);
        c.fillStyle = theme.accent;
        c.fill();
        c.restore();
      }
      if (this.ownerSprite) {
        const pr = Math.max(10, Math.min(13, ownerR * 0.28));
        const by = cy + ownerR + pr + 6;
        c.save();
        c.beginPath();
        c.arc(cx, by, pr, 0, TAU);
        c.fillStyle = theme.accent;
        c.shadowColor = 'rgba(50,35,15,.28)';
        c.shadowBlur = 10;
        c.shadowOffsetY = 2;
        c.fill();
        c.shadowColor = 'transparent';
        c.shadowBlur = 0;
        c.shadowOffsetY = 0;
        c.fillStyle = '#fffaf2';
        c.font = '600 ' + (pr * 1.02).toFixed(1) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
        c.textAlign = 'center';
        c.textBaseline = 'middle';
        c.fillText('你', cx, by + pr * 0.06);
        c.restore();
      }

      // 头像
      const painted = [];
      const labels = [];
      for (const ring of rings) {
        const cnt = ring.list.length;
        if (!cnt) continue;
        const start = -Math.PI / 2 + this.ringSpin + (ring.idx ? Math.PI / cnt : 0);
        ring.list.forEach((p, i) => {
          if (!p.sprite) return;
          const ang = start + i * TAU / cnt;
          const px = cx + ring.rr * Math.cos(ang);
          const py = cy + ring.rr * Math.sin(ang);
          const s = Math.max(0.4, ring.size * this._introScale(p));
          const rank = ranks.get(p) || 0;
          const gold = this.opts.showRank && rank >= 1 && rank <= 3;
          painted.push({ p, px, py, z: 1, radius: s, edge: 1, dx: 1, dy: 1, sh: 0, rank, gold });
          labels.push({ p, px, py, s, rank, gold, ang, spacing: ring.spacing });
        });
      }
      painted.sort((a, b) => (a.p === this.hot || a.p === this.selected ? 1 : 0) - (b.p === this.hot || b.p === this.selected ? 1 : 0));
      for (const o of painted) {
        const { p, px, py, rank, gold } = o;
        const isHot = p === this.hot || p === this.selected;
        const s = o.radius * (isHot ? clamp(this.hotScale, 1, 1.5) : 1);
        c.save();
        if (isHot) {
          c.shadowColor = 'rgba(60,45,25,.28)';
          c.shadowBlur = 18;
          c.shadowOffsetY = 5;
        }
        c.beginPath();
        c.arc(px, py, s + (gold ? Math.max(2.5, s * 0.11) : Math.max(1.5, s * 0.05)), 0, TAU);
        c.fillStyle = gold ? '#d6866a' : (this.groupColor.get(p.group) || theme.accent);
        c.fill();
        c.shadowColor = 'transparent';
        c.shadowBlur = 0;
        c.shadowOffsetY = 0;
        c.beginPath();
        c.arc(px, py, s + 1.2, 0, TAU);
        c.fillStyle = theme.paper;
        c.fill();
        c.beginPath();
        c.arc(px, py, s, 0, TAU);
        c.clip();
        c.drawImage(p.sprite[0], px - s, py - s, s * 2, s * 2);
        c.restore();
        if (gold) {
          this._drawRankBadge(c, px + s * 0.72, py - s * 0.72, Math.max(8, s * 0.36), rank, 1);
        }
      }
      // 名字 / 分数：按头像所在方向向外放，避免压住内圈或相邻头像
      if (this.opts.showLabels || this.opts.showCounts) {
        const dense = rings.length >= 3;
        const fsName = dense ? 11 : Math.max(12, Math.min(13.5, A * 0.044));
        const fsScore = dense ? 10 : Math.max(11, Math.min(12.5, A * 0.04));
        const lh = fsName + 2.5;
        const total = this.opts.showLabels ? (this.opts.showCounts ? lh + fsScore + 1.5 : lh) : fsScore + 1;
        c.save();
        c.lineJoin = 'round';
        for (const l of labels) {
          const ux = Math.cos(l.ang), uy = Math.sin(l.ang);
          const s = l.s;
          const gap = dense ? 2 : Math.max(4, s * 0.14);
          let ax, ay, align;
          if (uy < -0.5) {
            ax = l.px; ay = l.py - s - gap - total / 2; align = 'center';
          } else if (uy > 0.5) {
            ax = l.px; ay = l.py + s + gap + total / 2; align = 'center';
          } else if (ux >= 0) {
            ax = l.px + s + gap + 2; ay = l.py; align = 'left';
          } else {
            ax = l.px - s - gap - 2; ay = l.py; align = 'right';
          }
          const maxW = Math.max(42, l.spacing * 0.94);
          let ty = ay - total / 2;
          c.textAlign = align;
          c.textBaseline = 'middle';
          if (this.opts.showLabels) {
            const label = this._fitName(l.p.name || l.p.handle || '', maxW, fsName);
            c.font = '600 ' + fsName.toFixed(1) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
            c.strokeStyle = theme.paper;
            c.lineWidth = Math.max(2.5, fsName * 0.36);
            c.strokeText(label, ax, ty + fsName / 2);
            c.fillStyle = theme.dark ? '#f5efe0' : '#2b2417';
            c.fillText(label, ax, ty + fsName / 2);
            ty += lh;
          }
          if (this.opts.showCounts) {
            const txt = this._fmtScore(l.p.value) + ' 分';
            c.font = '600 ' + fsScore.toFixed(1) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
            c.strokeStyle = theme.paper;
            c.lineWidth = Math.max(2, fsScore * 0.36);
            c.strokeText(txt, ax, ty + fsScore / 2);
            c.fillStyle = theme.accent;
            c.fillText(txt, ax, ty + fsScore / 2);
          }
        }
        c.restore();
      }
      // 涟漪
      for (let i = this.ripples.length - 1; i >= 0; i--) {
        const rp = this.ripples[i];
        const t = (performance.now() - rp.t) / 620;
        if (t >= 1) { this.ripples.splice(i, 1); continue; }
        c.save();
        c.globalAlpha = (1 - t) * 0.55;
        c.strokeStyle = theme.accent;
        c.lineWidth = 1.6;
        c.beginPath();
        c.arc(rp.x, rp.y, rp.r * (0.6 + t * 2.4), 0, TAU);
        c.stroke();
        c.restore();
      }
      c.restore();
      this.painted = painted;
    }

    _introScale(p) {
      if (this.intro >= 1) return 1;
      const i = p.slot || 0;
      const t = clamp((this.intro - i * 0.0012) / 0.62, 0, 1);
      const back = 1.70158;
      return 1 + (back + 1) * Math.pow(t - 1, 3) + back * Math.pow(t - 1, 2);
    }

    _drawOrbits(c, r) {
      const j = this.jelly;
      const wob = 1 + j * 0.05;
      c.save();
      c.translate(this.cx, this.cy);
      const rings = [
        { a: 1.34, b: 0.62, rot: -0.44, col: this.theme.halo, lw: 1 },
        { a: 1.20, b: 0.84, rot: 0.66, col: this.theme.halo2, lw: 1 },
      ];
      for (const ring of rings) {
        c.save();
        c.rotate(ring.rot);
        c.globalAlpha = 1;
        c.beginPath();
        c.ellipse(0, 0, r * ring.a * wob, r * ring.b * (2 - wob), 0, 0, TAU);
        c.strokeStyle = ring.col;
        c.lineWidth = Math.max(0.7, r * 0.0022);
        c.stroke();
        c.restore();
      }
      // 两颗沿环运行的小点：位置跟着 sweep 走，静止也有生命
      const t = this.sweep;
      for (const [idx, ring] of rings.entries()) {
        const ang = t * (idx ? -1.6 : 1) + (idx ? 2.1 : 0.4);
        const ax = ring.a * Math.cos(ang), by = ring.b * Math.sin(ang);
        const cs = Math.cos(ring.rot), sn = Math.sin(ring.rot);
        const px = (ax * cs - by * sn) * r * wob;
        const py = (ax * sn + by * cs) * r * (2 - wob);
        const d = clamp(r * 0.009, 1.6, 4.2);
        const glow = c.createRadialGradient(px, py, 0, px, py, d * 5);
        glow.addColorStop(0, idx ? this.theme.halo2 : this.theme.halo);
        glow.addColorStop(1, 'rgba(0,0,0,0)');
        c.fillStyle = glow;
        c.fillRect(px - d * 5, py - d * 5, d * 10, d * 10);
        c.fillStyle = this.theme.dot;
        c.globalAlpha = idx ? 0.55 : 0.85;
        c.beginPath();
        c.arc(px, py, d, 0, TAU);
        c.fill();
        c.globalAlpha = 1;
      }
      c.restore();
    }

    /* 球面光照层：所有头像画完后，在球体圆内叠一层"左上亮、边缘暗"的渐变。
       这是廉价但决定性的一步——头像本身是平的，只有这层光让整团东西读成球体。 */
    _shade(c, r) {
      c.save();
      c.beginPath();
      c.arc(this.cx, this.cy, r, 0, TAU);
      c.clip();
      const g = c.createRadialGradient(
        this.cx - r * 0.34, this.cy - r * 0.44, r * 0.08,
        this.cx, this.cy, r * 1.04
      );
      g.addColorStop(0, this.theme.shadeHi);
      g.addColorStop(0.42, 'rgba(255,255,255,0)');
      g.addColorStop(0.74, this.theme.shadeLo.replace(/[\d.]+\)$/, '0.05)'));
      g.addColorStop(1, this.theme.shadeLo);
      c.fillStyle = g;
      c.fillRect(this.cx - r, this.cy - r, r * 2, r * 2);
      c.restore();
      // 边缘细亮线，把球从背景里"抠"出来
      c.save();
      c.beginPath();
      c.arc(this.cx, this.cy, r - 0.5, 0, TAU);
      c.strokeStyle = this.opts.theme === 'dark' ? 'rgba(255,255,255,.14)' : 'rgba(255,255,255,.34)';
      c.lineWidth = 1;
      c.stroke();
      c.restore();
    }

    _ringColor(p, peak) {
      if (this.opts.ringMode === 'none') return null;
      if (this.opts.ringMode === 'value') {
        if (this.opts.ringThreshold && p.value > this.opts.ringThreshold) return this.theme.accent;
        if (!this.opts.ringThreshold && peak > 1 && p.value === peak) return this.theme.accent;
        return null;
      }
      if (this.opts.ringMode === 'group') return this.groupRing.get(p.group) || null;
      return null;
    }

    /* ── 主循环 ── */
    _loop(now) {
      if (this.destroyed) return;
      const dt = clamp((now - (this.prev || now)) / 1000, 0, 1 / 30);
      this.prev = now;

      if (this.intro < 1) {
        this.intro = Math.min(1, this.intro + dt / 0.75);
        this.dirty = true;
      }

      // 姿态：聚焦补间 > 拖拽惯性 > 自动滚转（录制视频时由 exportVideo 接管）
      if (this._recording) {
        // 录制中不自动改姿态，由 exportVideo 的帧循环驱动
      } else if (this.focus) {
        const dur = reduced() ? 1 : 620;
        const t = clamp((now - this.focus.time) / dur, 0, 1);
        const e = this._easeOutBack(t, 1.06);
        this.orientation = qMul(qAxis(this.focus.axis[0], this.focus.axis[1], this.focus.axis[2], this.focus.angle * e), this.focus.from);
        if (t >= 1) this.focus = null;
        this.dirty = true;
      } else if (!this._fingers.size && !this.selected && !this._searchOpen) { // 悬停头像时继续转：否则鼠标一停在球上就像卡住，永远看不到背面
        const speed = Math.hypot(this.velocity[0], this.velocity[1]);
        if (speed > 0.014) {
          this.rotate(this.velocity[0] * dt, this.velocity[1] * dt);
          const decay = Math.exp(-4.6 * dt);      // 与帧率无关的摩擦
          this.velocity = [this.velocity[0] * decay, this.velocity[1] * decay];
          this.jellyVel += (clamp(speed, 0, 1.6) - this.jelly) * 42 * dt;
        } else if (this.run && now > this.freeze && !document.hidden && (this.opts.layoutMode === 'sphere' || this.opts.layoutMode === 'rings')) {
          if (this.opts.layoutMode === 'rings') {
            this.ringSpin = (this.ringSpin + this.opts.sweep * dt) % TAU;
            this.dirty = true;
          } else {
            this._autoRoll(dt);
          }
          this.jellyVel += (0 - this.jelly) * 42 * dt;
        } else {
          this.jellyVel += (0 - this.jelly) * 42 * dt;
        }
        this.jellyVel *= Math.pow(0.90, dt * 60);
        this.jelly += this.jellyVel * dt;
        if (Math.abs(this.jelly) < 1e-4) this.jelly = 0;
      }

      // 悬停放大：欠阻尼弹簧
      const target = this.selected ? 1.52 : this.hot ? 1.32 : 1;
      this.hotVel += (target - this.hotScale) * 130 * dt;
      this.hotVel *= Math.pow(0.86, dt * 60);
      this.hotScale += this.hotVel * dt;
      if (Math.abs(target - this.hotScale) < 0.002 && Math.abs(this.hotVel) < 0.02) {
        this.hotScale = target; this.hotVel = 0;
      } else this.dirty = true;

      if (this.ripples.length) this.dirty = true;

      this._loopNo = (this._loopNo || 0) + 1;
      const stride = this._paintStride || 1;
      if (this.dirty && this._loopNo % stride === 0) {
        const tPaint = performance.now();
        this._render();
        this.dirty = false;
        const cost = performance.now() - tPaint;
        this._renderCost = this._renderCost == null ? cost : this._renderCost * 0.86 + cost * 0.14;
        // 低端设备保护：只降低重绘频率（不改分辨率/标签/光效）；姿态仍在每个 rAF 更新，旋转速度不变。
        // 空闲自动旋转仅 5.8°/s（5× 时 29°/s），30fps 重绘已足够顺滑，直接省一半 CPU/GPU；拖拽/悬停/聚焦/录制保持 60fps。
        const idle = !this._recording && this.intro >= 1 && !this._fingers.size && !this.focus && !this.selected && !this.hot && !this.ripples.length;
        const rcost = this._renderCost;
        let want = this._paintStride || 1;
        if (idle) {
          if (rcost > 44) want = 4;
          else if (rcost > 28) want = 3;
          else if (rcost < 9 && want > 2) want = 2;
          if (want < 2) want = 2;
        } else {
          if (rcost > 26) want = rcost > 44 ? 3 : 2;
          else if (rcost < 14 && want > 1) want = want >= 3 ? want - 1 : 1;
          else if (rcost < 9) want = 1;
        }
        this._paintStride = want;
      }
      this._raf = requestAnimationFrame(this._loop);
    }

    _easeOutBack(t, s) {
      const c3 = (s || 1.70158) + 1;
      return 1 + c3 * Math.pow(t - 1, 3) + (s || 1.70158) * Math.pow(t - 1, 2);
    }

    // 自动滚转：偏航 + 俯仰双轴，让两极也扫过正面
    _autoRoll(dt) {
      this.sweep = (this.sweep + this.opts.sweep * dt) % TAU;
      const n = this.view.length;
      const cur = this._pathRotation(this.sweep, n);
      const prev = this._pathRotation(this.sweep - this.opts.sweep * dt, n);
      const delta = qMul(cur, qConj(prev));
      this.orientation = qMul(delta, this.orientation);
      this.dirty = true;
    }
    _pathRotation(t, n) {
      // 与参考实现 labixinyi/x-interaction-sphere 的 pathRotation 完全一致：
      // 偏航匀速转一圈；同时俯仰做两次 ±0.55 rad 的纬度摆动，把南北两极也带到正面可见区。
      // 一整个周期 t∈[0,2π) 就是参考成片里的 16 秒循环；每个头像都会在正面停留约 35% 的周期（z>0）。
      const pitch = n <= 3 ? 0.1 * Math.sin(t) : 0.55 * Math.sin(2 * t);
      return qMul(qAxis(1, 0, 0, pitch), qAxis(0, 1, 0, n <= 3 ? 0.25 * Math.sin(t) : t));
    }

    /* ── 交互 ── */
    rotate(dx, dy) {
      if (this._recording || ['mosaic', 'ranking', 'bubble', 'recap', 'funnel', 'bars', 'scatter', 'treemap'].indexOf(this.opts.layoutMode) >= 0) return;
      const n = Math.hypot(dx, dy);
      if (!n) return;
      this.orientation = qMul(qAxis(dy / n, dx / n, 0, n), this.orientation);
      this.dirty = true;
    }
    play(flag) {
      if (this._recording) return this;
      this.run = flag === undefined ? !this.run : !!flag;
      this.velocity = [0, 0];
      this.freeze = 0;
      if (this.run) this.clear();
      this._syncChrome();
      this.host.dispatchEvent(new CustomEvent('sphere:play', { detail: { running: this.run } }));
      this.dirty = true;
      return this;
    }
    setTheme(name) {
      if (this._recording) return this;
      this.opts.theme = name || 'light';
      this.theme = this._theme();
      this.host.setAttribute('data-theme', this.theme.dark ? 'dark' : 'light');
      this.tainted = false;
      this._ball = null;
      this._paintSky();
      this._sprites();
      this.dirty = true;
      return this;
    }
    setLayout(mode) {
      if (this._recording) return this;
      this.opts.layoutMode = ['rings', 'mosaic', 'ranking', 'bubble', 'recap', 'funnel', 'bars', 'scatter', 'treemap'].indexOf(mode) >= 0 ? mode : 'sphere';
      this.selected = null;
      this.focus = null;
      this.velocity = [0, 0];
      if (this.card) this.card.hidden = true;
      this.dirty = true;
      return this;
    }
    setZoom(z) {
      if (this._recording) return this;
      this.zoom = clamp(z, this.opts.minZoom, this.opts.maxZoom);
      this._paintSky();
      this._syncChrome();
      this.dirty = true;
      return this;
    }
    reset(silent) {
      if (this._recording) return this;
      this.velocity = [0, 0];
      this.sweep = 0;
      this.ringSpin = 0;
      this.autoPrev = null;
      this.orientation = this._initial(this.view.length);
      this.zoom = this.opts.zoom;
      this.jelly = 0;
      this.jellyVel = 0;
      this._paintSky();
      this._syncChrome();
      this.dirty = true;
      if (!silent) this.clear();
      return this;
    }
    clear() {
      if (this._recording) return this;
      this.selected = null;
      this.focus = null;
      if (this.card) this.card.hidden = true;
      this.host.classList.remove('is-focused');
      this.dirty = true;
      return this;
    }
    focusItem(id) {
      if (this._recording) return this;
      const p = this.all.find(x => x.id === String(id));
      if (!p) return this;
      if (!this.view.some(x => x.id === p.id)) this.filter('all', true);
      const target = this.view.find(x => x.id === p.id) || p;
      this.selected = target;
      this.velocity = [0, 0];
      this.hot = null;
      this._hideTip();
      this._closeSearch();
      const v = qRot(target.xyz, this.orientation);
      const { axis, angle } = axisAngle(v, [0, 0, 1]);
      this.focus = { from: this.orientation, axis, angle, time: performance.now() };
      // 转动到正面后把头像摆到圆心偏上一点，视觉更稳
      this.ripples.push({ x: this.cx, y: this.cy, r: this.R * this.zoom * 0.34, t: performance.now() });
      this.host.classList.add('is-focused');
      this._fillCard(target);
      this.live.textContent = target.name + ' ' + target.value + this.labels.interactions;
      if (this.opts.onSelect) this.opts.onSelect(target);
      this.host.dispatchEvent(new CustomEvent('sphere:select', { detail: target }));
      this.dirty = true;
      return this;
    }
    _fillCard(p) {
      if (!this.card) return;
      const c = this.card.querySelector('.as-portrait');
      const g = c.getContext('2d');
      g.clearRect(0, 0, c.width, c.height);
      const src = p.sprite && p.sprite[0];
      if (src) g.drawImage(src, 0, 0, c.width, c.height);
      this.card.querySelector('.as-who b').textContent = p.name;
      this.card.querySelector('.as-who small').textContent = p.handle ? '@' + p.handle : p.group;
      this.card.querySelector('.as-v').textContent = fmt(p.value);
      this.card.querySelector('.as-facts span:first-child i').textContent = this.labels.interactions;
      this.card.querySelector('.as-g').textContent =
        this.groupLabels[p.group] || (p.group === 'default' ? '—' : p.group);
      this.card.querySelector('.as-facts span:last-child i').textContent = '分组';
      const link = this.card.querySelector('.as-link');
      if (p.url) { link.href = p.url; link.hidden = false; }
      else link.hidden = true;
      this.card.hidden = false;
      // 卡片入场：内容换掉后重放一次
      this.card.classList.remove('is-in');
      void this.card.offsetWidth;
      this.card.classList.add('is-in');
    }
    _pick(x, y) {
      for (let i = this.painted.length - 1; i >= 0; i--) {
        const o = this.painted[i];
        const u = x - o.px, v = y - o.py;
        if (Math.abs(u) > o.radius + 3 || Math.abs(v) > o.radius + 3) continue;
        const det = o.dx * o.dy - o.sh * o.sh;
        if (det <= 0) continue;
        if (Math.hypot(o.dy * u - o.sh * v, o.dx * v - o.sh * u) <= (o.radius + 2) * det) return o.p;
      }
      return null;
    }
    _showTip(p, x, y) {
      this.tooltip.hidden = false;
      this.tooltip.innerHTML = '<b></b><span></span>';
      this.tooltip.querySelector('b').textContent = p.name;
      this.tooltip.querySelector('span').textContent =
        (p.handle ? '@' + p.handle + ' · ' : '') + p.value + this.labels.interactions;
      this._tipAt = { x, y };
      this._placeTip(x, y, true);
    }
    _moveTip(x, y) {
      this._tipAt = { x, y };
      this._placeTip(x, y, false);
    }
    _placeTip(x, y, snap) {
      const b = this.tooltip;
      if (b.hidden) return;
      const w = b.offsetWidth || 160, h = b.offsetHeight || 40;
      const tx = clamp(x - w / 2, 8, this.W - w - 8);
      const ty = y > h + 44 ? y - h - 22 : y + 34;
      const k = snap ? 1 : 0.34;
      this._tipPos = this._tipPos
        ? { x: this._tipPos.x + (tx - this._tipPos.x) * k, y: this._tipPos.y + (ty - this._tipPos.y) * k }
        : { x: tx, y: ty };
      b.style.transform = 'translate3d(' + this._tipPos.x.toFixed(1) + 'px,' + this._tipPos.y.toFixed(1) + 'px,0)';
    }
    _hideTip() {
      this.tooltip.hidden = true;
      this.hot = null;
      this.canvas.style.cursor = 'grab';
      this.dirty = true;
    }

    /* ── 搜索 ── */
    _openSearch() {
      if (!this.search) return;
      this._searchOpen = true;
      this.search.classList.add('is-open');
      this._search();
    }
    _closeSearch() {
      if (!this.search || !this._searchOpen) return;
      this._searchOpen = false;
      this.search.classList.remove('is-open');
      this.results.hidden = true;
      this.input.value = '';
      this.input.blur();
    }
    _search() {
      if (!this.search) return;
      const term = this.input.value.trim().toLowerCase().replace(/^@/, '');
      let list = this.all.filter(p =>
        p.name.toLowerCase().includes(term) || p.handle.toLowerCase().includes(term)
      );
      const weight = p =>
        p.handle.toLowerCase() === term ? 4
          : p.name.toLowerCase() === term ? 3
            : p.handle.toLowerCase().startsWith(term) ? 2 : 1;
      list.sort((a, b) => weight(b) - weight(a) || b.value - a.value);
      this._matches = list.slice(0, 24);
      this._matchIndex = 0;
      this.results.innerHTML = '';
      this.results.hidden = false;
      if (!this._matches.length) {
        const d = document.createElement('div');
        d.className = 'as-empty';
        d.textContent = this.labels.empty;
        this.results.appendChild(d);
        return;
      }
      this._matches.forEach((p, i) => {
        const b = document.createElement('button');
        b.type = 'button';
        b.className = 'as-result' + (i === 0 ? ' is-active' : '');
        const cv = document.createElement('canvas');
        cv.width = cv.height = 160;
        cv.getContext('2d').drawImage(p.sprite ? p.sprite[0] : proceduralAvatar(p, this.theme), 0, 0, 160, 160);
        const span = document.createElement('span');
        const n = document.createElement('b');
        const s = document.createElement('small');
        n.textContent = p.name;
        s.textContent = (p.handle ? '@' + p.handle + ' · ' : '') + p.value + this.labels.interactions;
        span.append(n, s);
        b.append(cv, span);
        b.addEventListener('click', () => this.focusItem(p.id));
        this.results.appendChild(b);
      });
    }
    _moveMatch(dir) {
      if (!this._matches.length) return;
      const kids = this.results.children;
      kids[this._matchIndex].classList.remove('is-active');
      this._matchIndex = (this._matchIndex + dir + this._matches.length) % this._matches.length;
      kids[this._matchIndex].classList.add('is-active');
      kids[this._matchIndex].scrollIntoView({ block: 'nearest' });
    }

    /* ── 界面同步 ── */
    _syncChrome() {
      if (this.playBtn) {
        this.playBtn.innerHTML = this.run
          ? '<svg viewBox="0 0 24 24"><rect x="6" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none"/><rect x="14" y="4.5" width="4" height="15" rx="1.2" fill="currentColor" stroke="none"/></svg>'
          : '<svg viewBox="0 0 24 24"><path d="M7 4.4q0-1.6 1.5-.7l11.4 7q1.1.8 0 1.6l-11.4 7q-1.5.9-1.5-.7z" fill="currentColor" stroke="none"/></svg>';
        this.playBtn.title = this.run ? this.labels.pause : this.labels.play;
        this.playBtn.setAttribute('aria-label', this.playBtn.title);
      }
      if (this.scaleLabel) this.scaleLabel.textContent = this.zoom.toFixed(1) + '×';
      this.host.dispatchEvent(new CustomEvent('sphere:zoom', { detail: { zoom: this.zoom } }));
      if (this.hint) {
        this.hint.textContent = this.view.length
          ? (this.opts.layoutMode === 'mosaic' ? '拼图预览 · 点击头像看资料 · 在选项栏调整比例/间距后下载图片' : this.labels.hint)
          : '没有可展示的数据';
      }
    }

    /* ── 拼图视图 ── */
    _ratioOf(s) {
      const m = String(s || '1:1').split(':');
      const a = parseFloat(m[0]), b = parseFloat(m[1]);
      return a > 0 && b > 0 ? [a, b] : [1, 1];
    }
    _mosaicRound(g, x, y, w, h, r) {
      r = Math.max(0, Math.min(r, w / 2, h / 2));
      g.beginPath();
      g.moveTo(x + r, y);
      g.arcTo(x + w, y, x + w, y + h, r);
      g.arcTo(x + w, y + h, x, y + h, r);
      g.arcTo(x, y + h, x, y, r);
      g.arcTo(x, y, x + w, y, r);
      g.closePath();
    }
    _drawMosaic(g, w, h, items, o = {}) {
      const theme = this.theme;
      g.save();
      g.fillStyle = theme.paper;
      g.fillRect(0, 0, w, h);
      const glow = g.createRadialGradient(w * 0.5, h * 0.12, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
      glow.addColorStop(0, theme.dark ? 'rgba(255,255,255,.06)' : 'rgba(255,255,255,.62)');
      glow.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = glow;
      g.fillRect(0, 0, w, h);
      const pad = Math.round(Math.min(w, h) * (o.pad == null ? 0.055 : o.pad));
      const showLabels = o.labels !== false;
      const showCounts = o.counts !== false;
      let top = pad;
      const owner = this.opts.owner;
      if (owner && o.header !== false) {
        const hs = Math.max(15, Math.round(Math.min(w, h) * 0.038));
        g.fillStyle = theme.ink;
        g.textAlign = 'left';
        g.textBaseline = 'top';
        g.font = '600 ' + hs + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
        g.fillText('@' + (owner.handle || '') + ' 的互动拼图', pad, top);
        g.fillStyle = theme.dark ? 'rgba(245,239,224,.6)' : 'rgba(43,36,23,.55)';
        g.font = '500 ' + Math.max(11, Math.round(hs * 0.54)) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
        g.fillText('按互动分从高到低', pad, top + hs + Math.max(3, hs * 0.14));
        g.textAlign = 'right';
        g.textBaseline = 'top';
        g.fillStyle = theme.accent;
        g.font = '600 ' + Math.max(13, Math.round(hs * 0.72)) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
        g.fillText(items.length + ' 人', w - pad, top + hs * 0.22);
        top += Math.round(hs * 2.2);
      }
      const n = items.length;
      if (!n) { g.restore(); return []; }
      const gap = Math.round(Math.min(w, h) * clamp(o.gap == null ? 0.028 : o.gap, 0, 0.1));
      const availW = w - pad * 2;
      const availH = h - top - pad;
      const labelUnit = showLabels ? (showCounts ? 0.46 : 0.24) : 0;
      // 遍历列数，选出缩略图最大的网格；空位越少越优先
      let pick = null;
      const maxCols = Math.max(1, Math.min(n, o.cols || 12));
      for (let cols = 1; cols <= maxCols; cols++) {
        const rows = Math.ceil(n / cols);
        let cw = (availW - gap * (cols - 1)) / cols;
        const maxCw = ((availH - gap * (rows - 1)) / rows) / (1 + labelUnit);
        if (cw > maxCw) cw = maxCw;
        if (cw <= 2) continue;
        const score = cw * 1000 - (cols * rows - n) * 1.2;
        if (!pick || score > pick.score) pick = { cols, rows, cw, score };
      }
      if (!pick) { g.restore(); return []; }
      const cols = pick.cols, rows = pick.rows;
      const cw = Math.floor(pick.cw);
      const labelH = cw * labelUnit;
      const cellH = cw + labelH;
      const gridW = cols * cw + (cols - 1) * gap;
      const gridH = rows * cellH + (rows - 1) * gap;
      const x0 = pad + (availW - gridW) / 2;
      const y0 = top + Math.max(0, (availH - gridH) / 2);
      const shape = o.shape || this.opts.mosaicShape || 'rounded';
      const radius = shape === 'circle' ? cw / 2 : shape === 'square' ? 0 : Math.min(cw * 0.15, 30);
      const ranks = this.opts.showRank ? this._rankMap() : null;
      const painted = [];
      const fsName = clamp(cw * 0.175, 10.5, 18);
      const fsScore = Math.max(10, fsName * 0.86);
      items.forEach((p, i) => {
        const col = i % cols, row = Math.floor(i / cols);
        const cx = x0 + col * (cw + gap) + cw / 2;
        const cy = y0 + row * (cellH + gap) + cw / 2;
        const rad = cw / 2;
        g.save();
        g.shadowColor = 'rgba(40,30,15,.20)';
        g.shadowBlur = cw * 0.09;
        g.shadowOffsetY = cw * 0.03;
        if (shape === 'circle') { g.beginPath(); g.arc(cx, cy, rad, 0, TAU); }
        else this._mosaicRound(g, cx - rad, cy - rad, cw, cw, radius);
        g.fillStyle = theme.tile || theme.paper;
        g.fill();
        g.restore();
        g.save();
        if (shape === 'circle') { g.beginPath(); g.arc(cx, cy, rad, 0, TAU); }
        else this._mosaicRound(g, cx - rad, cy - rad, cw, cw, radius);
        g.clip();
        const img = p.image || (p.sprite && p.sprite[0]);
        if (img) {
          const iw = img.naturalWidth || img.width || 1, ih = img.naturalHeight || img.height || 1;
          const side = Math.min(iw, ih);
          try { g.drawImage(img, (iw - side) / 2, (ih - side) / 2, side, side, cx - rad, cy - rad, cw, cw); }
          catch (e) { /* 图片尚未就绪时留底色 */ }
        } else {
          g.fillStyle = theme.tile || theme.paper;
          g.fillRect(cx - rad, cy - rad, cw, cw);
          g.fillStyle = mixHex(this.groupColor.get(p.group) || theme.accent, theme.tile || '#fffdf9', 0.45);
          g.beginPath();
          g.arc(cx, cy - cw * 0.12, cw * 0.16, 0, TAU);
          g.fill();
          g.beginPath();
          g.ellipse(cx, cy + cw * 0.34, cw * 0.30, cw * 0.22, 0, Math.PI, TAU);
          g.fill();
        }
        g.restore();
        const rank = ranks ? (ranks.get(p) || 0) : 0;
        const gold = !!(ranks && rank >= 1 && rank <= 3);
        g.save();
        g.lineWidth = Math.max(1.5, cw * 0.032);
        g.strokeStyle = gold ? '#d6866a' : (this.groupColor.get(p.group) || theme.accent);
        if (shape === 'circle') { g.beginPath(); g.arc(cx, cy, Math.max(1, rad - g.lineWidth / 2), 0, TAU); }
        else {
          const lw = g.lineWidth;
          const rr = Math.max(0, radius - lw / 2);
          const x = cx - rad + lw / 2, y = cy - rad + lw / 2, sz = cw - lw;
          const lim = Math.min(rr, sz / 2);
          g.beginPath();
          g.moveTo(x + lim, y);
          g.arcTo(x + sz, y, x + sz, y + sz, lim);
          g.arcTo(x + sz, y + sz, x, y + sz, lim);
          g.arcTo(x, y + sz, x, y, lim);
          g.arcTo(x, y, x + sz, y, lim);
          g.closePath();
        }
        g.stroke();
        g.restore();
        painted.push({ p, px: cx, py: cy, z: 1, radius: rad, edge: 1, dx: 1, dy: 1, sh: 0, rank, gold });
        if (gold && cw >= 34) {
          const br = Math.max(7, Math.min(10, cw * 0.15));
          const bx = cx + rad - br * 0.35, by = cy - rad + br * 0.35;
          g.save();
          g.beginPath();
          g.arc(bx, by, br, 0, TAU);
          g.fillStyle = '#d6866a';
          g.shadowColor = 'rgba(90,60,10,.3)';
          g.shadowBlur = br * 0.5;
          g.shadowOffsetY = br * 0.14;
          g.fill();
          g.shadowColor = 'transparent';
          g.shadowBlur = 0;
          g.shadowOffsetY = 0;
          g.lineWidth = Math.max(1, br * 0.14);
          g.strokeStyle = '#fff7e2';
          g.stroke();
          g.fillStyle = '#3a2606';
          g.font = '700 ' + (br * 1.2).toFixed(1) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
          g.textAlign = 'center';
          g.textBaseline = 'middle';
          g.fillText(String(rank), bx, by + br * 0.06);
          g.restore();
        }
        if (showLabels) {
          const maxW = cw + gap * 0.8;
          g.save();
          g.textAlign = 'center';
          g.textBaseline = 'top';
          let ty = cy + rad + Math.max(3, cw * 0.06);
          g.fillStyle = theme.dark ? '#f5efe0' : '#2b2417';
          g.font = '600 ' + fsName.toFixed(1) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
          g.fillText(this._fitName(p.name || p.handle || '', maxW, fsName), cx, ty);
          if (showCounts) {
            ty += fsName * 1.18;
            g.fillStyle = theme.accent;
            g.font = '600 ' + fsScore.toFixed(1) + 'px "Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
            g.fillText(this._fmtScore(p.value) + ' 分', cx, ty);
          }
          g.restore();
        }
      });
      g.restore();
      return painted;
    }
    /* ═══ 新增静态视图（榜单 / 气泡 / 回顾）═══ */
    _paintAvatar(c, p, x, y, rad, ringColor) {
      c.save();
      c.beginPath(); c.arc(x, y, rad, 0, TAU); c.closePath();
      c.save(); c.clip();
      const sp = p && p.sprite && p.sprite[0];
      if (sp) c.drawImage(sp, x - rad, y - rad, rad * 2, rad * 2);
      else { c.fillStyle = this.theme.tile || '#e9e1d2'; c.fillRect(x - rad, y - rad, rad * 2, rad * 2); }
      c.restore();
      if (ringColor) {
        c.beginPath(); c.arc(x, y, rad, 0, TAU);
        c.lineWidth = Math.max(1.5, rad * 0.075); c.strokeStyle = ringColor; c.stroke();
      }
      c.beginPath(); c.arc(x, y, rad, 0, TAU);
      c.lineWidth = 1; c.strokeStyle = 'rgba(60,45,25,.12)'; c.stroke();
      c.restore();
    }

    /* ── 新增样式：倒三角漏斗 / 堆叠条形 / 互动象限 / 树图（都支持悬停、点击与 PNG 导出） ── */
    _renderFunnel(c) {
      const w = this.W, h = this.H, theme = this.theme;
      c.clearRect(0, 0, w, h);
      c.save();
      c.fillStyle = theme.paper; c.fillRect(0, 0, w, h);
      const F = '"Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
      const FD = '"Newsreader","Noto Serif SC","STZhongsong","Songti SC",Georgia,serif';
      const items = this.view.slice().sort((a, b) => b.value - a.value);
      const totalN = items.length;
      const shown = items.slice(0, 24);
      const m = Math.round(clamp(w * 0.04, 20, 44));
      const subCol = theme.dark ? 'rgba(245,239,224,.70)' : 'rgba(43,36,23,.68)';
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.fillStyle = theme.ink;
      c.font = '700 ' + Math.round(clamp(w * 0.033, 23, 36)) + 'px ' + FD;
      c.fillText('互动漏斗', m, m + 28);
      c.fillStyle = subCol; c.font = '500 13px ' + F;
      c.fillText('倒三角统计图 · 条宽按名次收窄 × 互动分占比 · 展示前 ' + shown.length + (totalN > shown.length ? ' / 共 ' + totalN + ' 人' : ' 人'), m, m + 51);
      c.fillStyle = subCol; c.font = '500 12px ' + F;
      c.fillText(this.opts.scopeInfo || '范围：全部已抓样本 · 分数按 xcircle 权重与 30 天半衰期计算', m, m + 69);
      if (this.opts.owner && this.opts.owner.handle) {
        c.textAlign = 'right'; c.fillStyle = theme.accent; c.font = '600 14px ' + F;
        c.fillText('@' + this.opts.owner.handle, w - m, m + 28);
      }
      this.painted = [];
      const top = m + 98;
      const footerH = 28;
      const bottom = h - Math.max(14, m * 0.5) - footerH;
      const n = shown.length;
      if (!n) {
        c.textAlign = 'left'; c.fillStyle = subCol; c.font = '500 15px ' + F;
        c.fillText('暂无互动数据', m, top + 24);
        c.restore(); return;
      }
      const rowH = Math.min(44, Math.max(26, (bottom - top) / n));
      const gap = Math.max(4, Math.min(8, rowH * 0.18));
      const barH = Math.max(20, Math.min(34, rowH - gap));
      const cx = w / 2;
      const availW = w - m * 2;
      const minW = Math.max(170, Math.min(availW * 0.36, 300));
      const maxW = Math.min(availW, 920);
      const maxVal = Math.max(0.001, shown[0].value);
      const shade = (hex, amt) => {
        const mm = /^#([0-9a-f]{6})$/i.exec(String(hex || ''));
        if (!mm) return hex;
        const num = parseInt(mm[1], 16);
        let r = (num >> 16) & 255, g = (num >> 8) & 255, b = num & 255;
        const to = amt < 0 ? 0 : 255, a = Math.abs(amt);
        r = Math.round(r + (to - r) * a); g = Math.round(g + (to - g) * a); b = Math.round(b + (to - b) * a);
        return 'rgb(' + r + ',' + g + ',' + b + ')';
      };
      // 漏斗轮廓底影：始终上宽下窄（对称三角形楼梯）
      c.save(); c.globalAlpha = theme.dark ? 0.07 : 0.045; c.fillStyle = theme.ink;
      c.beginPath();
      c.moveTo(cx - maxW / 2, top - gap * 0.4); c.lineTo(cx + maxW / 2, top - gap * 0.4);
      c.lineTo(cx + minW / 2, bottom + gap * 0.4); c.lineTo(cx - minW / 2, bottom + gap * 0.4);
      c.closePath(); c.fill(); c.restore();
      const painted = [];
      shown.forEach((p, i) => {
        const yc = top + i * rowH + rowH / 2;
        // 包络随名次线性收窄（保证任何数据都是倒三角），条宽 = 包络宽度 × 分数占比（高分更接近包络上限）
        const envW = maxW - (maxW - minW) * (n > 1 ? i / (n - 1) : 0);
        const ratio = Math.max(0, Math.min(1, p.value / maxVal));
        const bw = Math.max(barH, minW + (envW - minW) * Math.pow(ratio, 0.72));
        const x0 = cx - bw / 2;
        const gcol = (this.groupColor && this.groupColor.get(p.group)) || theme.accent;
        const grad = c.createLinearGradient(x0, 0, x0 + bw, 0);
        grad.addColorStop(0, gcol);
        grad.addColorStop(1, shade(gcol, -0.24));
        c.save();
        c.shadowColor = 'rgba(' + (theme.dark ? '0,0,0' : '60,45,25') + ',.18)';
        c.shadowBlur = 8; c.shadowOffsetY = 2;
        c.fillStyle = grad;
        c.beginPath();
        if (c.roundRect) c.roundRect(x0, yc - barH / 2, bw, barH, barH / 2); else c.rect(x0, yc - barH / 2, bw, barH);
        c.fill();
        c.restore();
        c.save(); c.globalAlpha = 0.26; c.strokeStyle = '#fff'; c.lineWidth = 1;
        c.beginPath();
        if (c.roundRect) c.roundRect(x0 + 1, yc - barH / 2 + 1, bw - 2, barH - 2, (barH - 2) / 2); else c.rect(x0 + 1, yc - barH / 2 + 1, bw - 2, barH - 2);
        c.stroke(); c.restore();
        c.save();
        c.shadowColor = 'rgba(0,0,0,.30)'; c.shadowBlur = 4; c.shadowOffsetY = 1;
        c.fillStyle = '#fff';
        const fRank = Math.max(10, Math.min(14, barH * 0.42));
        c.textBaseline = 'middle'; c.textAlign = 'left';
        c.font = '700 ' + fRank + 'px ' + F;
        c.fillText(String(i + 1).padStart(2, '0'), x0 + 10, yc + 1);
        const avD = Math.max(18, Math.min(26, barH - 6));
        const avX = x0 + 10 + fRank * 1.65 + 6 + avD / 2;
        this._paintAvatar(c, p, avX, yc, avD / 2, 'rgba(255,255,255,.88)');
        painted.push({ p: p, px: avX, py: yc, radius: avD / 2 + 2, z: 1, edge: 1, dx: 1, dy: 1, sh: 0 });
        const nameX = avX + avD / 2 + 8;
        const fName = Math.max(11, Math.min(14, barH * 0.42));
        c.font = '700 ' + Math.max(11, Math.min(13, barH * 0.40)) + 'px ' + F;
        const scoreTxt = this._fmtScore(p.value) + ' 分';
        const sw = c.measureText(scoreTxt).width;
        c.textAlign = 'right';
        c.fillText(scoreTxt, x0 + bw - 12, yc + 1);
        c.textAlign = 'left';
        c.font = '600 ' + fName + 'px ' + F;
        c.fillText(this._fitName(p.name || p.handle, Math.max(20, x0 + bw - 12 - sw - 10 - nameX), fName), nameX, yc + 1);
        c.restore();
      });
      this.painted = painted;
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.fillStyle = subCol; c.font = '500 11px ' + F;
      const foot = totalN > shown.length
        ? '展示前 ' + shown.length + ' 名（共 ' + totalN + ' 人）· 上方切「50 人 / 全部」可载入更多 · 越往下越窄'
        : '共 ' + totalN + ' 人 · 漏斗越往下越窄，条宽同时反映互动分 · 双向优先（单向互动 ×0.5）';
      c.fillText(foot, m, h - Math.max(12, Math.round(m * 0.32)));
      c.restore();
    }

    _renderBars(c) {
      const w = this.W, h = this.H, theme = this.theme;
      c.clearRect(0, 0, w, h);
      c.save();
      c.fillStyle = theme.paper; c.fillRect(0, 0, w, h);
      const F = '"Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
      const FD = '"Newsreader","Noto Serif SC","STZhongsong","Songti SC",Georgia,serif';
      const items = this.view.slice().sort((a, b) => b.value - a.value);
      const totalN = items.length;
      const shown = items.slice(0, 24);
      const m = Math.round(clamp(w * 0.04, 20, 44));
      const subCol = theme.dark ? 'rgba(245,239,224,.70)' : 'rgba(43,36,23,.68)';
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.fillStyle = theme.ink;
      c.font = '700 ' + Math.round(clamp(w * 0.033, 23, 36)) + 'px ' + FD;
      c.fillText('互动条形图', m, m + 28);
      c.fillStyle = subCol; c.font = '500 13px ' + F;
      c.fillText('横向堆叠柱状图 · 柱长 = 互动分（我发出 + 对方发来）· 展示前 ' + shown.length + (totalN > shown.length ? ' / 共 ' + totalN + ' 人' : ' 人'), m, m + 51);
      c.fillStyle = subCol; c.font = '500 12px ' + F;
      c.fillText(this.opts.scopeInfo || '范围：全部已抓样本 · 双向优先（单向互动 ×0.5）', m, m + 69);
      if (this.opts.owner && this.opts.owner.handle) {
        c.textAlign = 'right'; c.fillStyle = theme.accent; c.font = '600 14px ' + F;
        c.fillText('@' + this.opts.owner.handle, w - m, m + 28);
      }
      this.painted = [];
      const top = m + 98;
      const footerH = 28;
      const bottom = h - Math.max(14, m * 0.5) - footerH;
      const n = shown.length;
      if (!n) { c.textAlign = 'left'; c.fillStyle = subCol; c.font = '500 15px ' + F; c.fillText('暂无互动数据', m, top + 24); c.restore(); return; }
      const rowH = Math.min(48, Math.max(34, (bottom - top) / n));
      const rankW = 28;
      const avD = Math.max(22, Math.min(28, rowH * 0.62));
      const labelW = Math.min(230, Math.max(116, w * 0.26));
      const valW = 58;
      const bx = m + rankW + labelW + 12;
      const barW = Math.max(60, w - m - valW - bx);
      const factor = p => (this.opts.mutualFirst && p.group !== 'mutual') ? 0.5 : 1;
      const eff = p => {
        const a0 = (p.raw && p.raw.sent) || 0, b0 = (p.raw && p.raw.received) || 0;
        const f = factor(p);
        if (!a0 && !b0) return { a: (p.value || 0) * f, b: 0, total: (p.value || 0) * f };
        return { a: a0 * f, b: b0 * f, total: (a0 + b0) * f };
      };
      const effs = shown.map(eff);
      const maxTotal = Math.max(0.001, ...effs.map(e => e.total));
      // 网格线与刻度
      c.lineWidth = 1;
      for (let k = 0; k <= 4; k++) {
        const gx = bx + barW * k / 4;
        c.strokeStyle = theme.dark ? 'rgba(245,239,224,.10)' : 'rgba(43,36,23,.08)';
        c.beginPath(); c.moveTo(gx, top - 4); c.lineTo(gx, bottom + 2); c.stroke();
        c.fillStyle = subCol; c.font = '500 10px ' + F; c.textAlign = 'center'; c.textBaseline = 'alphabetic';
        c.fillText(this._fmtScore(maxTotal * k / 4), gx, top - 8);
      }
      const colA = (this.groupColor && this.groupColor.get('sent')) || theme.accent;
      const colB = (this.groupColor && this.groupColor.get('received')) || '#9c87f5';
      const painted = [];
      shown.forEach((p, i) => {
        const yc = top + i * rowH + rowH / 2;
        // 名次
        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillStyle = i < 3 ? theme.accent : (theme.dark ? 'rgba(245,239,224,.48)' : 'rgba(43,36,23,.38)');
        c.font = (i < 3 ? '700 ' : '600 ') + (i < 3 ? 16 : 14) + 'px ' + F;
        c.fillText(String(i + 1).padStart(2, '0'), m, yc + 1);
        // 头像
        const avX = m + rankW + avD / 2;
        this._paintAvatar(c, p, avX, yc, avD / 2, (this.groupColor && this.groupColor.get(p.group)) || null);
        painted.push({ p: p, px: avX, py: yc, radius: avD / 2 + 1, z: 1, edge: 1, dx: 1, dy: 1, sh: 0 });
        // 名字 + @handle
        const labX = avX + avD / 2 + 8;
        c.textAlign = 'left'; c.textBaseline = 'middle';
        c.fillStyle = theme.ink; c.font = '600 13px ' + F;
        c.fillText(this._fitName(p.name || p.handle, Math.max(30, m + rankW + labelW - labX - 2), 13), labX, yc - 6);
        c.fillStyle = subCol; c.font = '500 10.5px ' + F;
        c.fillText(this._fitName('@' + p.handle, Math.max(30, m + rankW + labelW - labX - 2), 10.5), labX, yc + 9);
        // 轨道 + 堆叠条
        const bh = Math.min(16, Math.max(10, rowH * 0.36));
        c.fillStyle = theme.dark ? 'rgba(245,239,224,.07)' : 'rgba(43,36,23,.055)';
        c.beginPath();
        if (c.roundRect) c.roundRect(bx, yc - bh / 2, barW, bh, bh / 2); else c.rect(bx, yc - bh / 2, barW, bh);
        c.fill();
        const e = effs[i];
        const totW = e.total > 0 ? Math.max(3, barW * Math.min(1, e.total / maxTotal)) : 0;
        if (totW > 0) {
          const wA = e.a + e.b > 0 ? totW * e.a / (e.a + e.b) : totW;
          const wB = totW - wA;
          c.save();
          c.beginPath();
          if (c.roundRect) c.roundRect(bx, yc - bh / 2, totW, bh, bh / 2); else c.rect(bx, yc - bh / 2, totW, bh);
          c.clip();
          c.fillStyle = colA; c.fillRect(bx, yc - bh / 2, wA, bh);
          c.fillStyle = colB; c.fillRect(bx + wA, yc - bh / 2, wB + 1, bh);
          // 轻高光
          c.fillStyle = 'rgba(255,255,255,.18)'; c.fillRect(bx, yc - bh / 2, totW, bh * 0.42);
          c.restore();
        }
        // 分数
        c.textAlign = 'right'; c.textBaseline = 'middle';
        c.fillStyle = theme.ink; c.font = '700 13px ' + F;
        c.fillText(this._fmtScore(p.value) + ' 分', w - m, yc + 1);
      });
      this.painted = painted;
      // 页脚图例
      const fy = h - Math.max(12, Math.round(m * 0.32));
      let fx = m;
      [['我发出 A', colA], ['对方发来 B', colB]].forEach((it) => {
        c.fillStyle = it[1]; c.beginPath(); c.arc(fx + 4, fy - 4, 4, 0, TAU); c.fill();
        c.fillStyle = subCol; c.font = '500 11px ' + F; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
        c.fillText(it[0], fx + 12, fy);
        fx += 12 + c.measureText(it[0]).width + 14;
      });
      c.fillStyle = subCol; c.font = '500 11px ' + F;
      c.fillText((totalN > shown.length ? '展示前 ' + shown.length + ' / 共 ' + totalN + ' 人' : '共 ' + totalN + ' 人') + ' · 柱长按最高分归一 · 双向优先时单向 ×0.5', fx + 2, fy);
      c.restore();
    }

    _renderScatter(c) {
      const w = this.W, h = this.H, theme = this.theme;
      c.clearRect(0, 0, w, h);
      c.save();
      c.fillStyle = theme.paper; c.fillRect(0, 0, w, h);
      const F = '"Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
      const FD = '"Newsreader","Noto Serif SC","STZhongsong","Songti SC",Georgia,serif';
      const items = this.view.slice().sort((a, b) => b.value - a.value);
      const m = Math.round(clamp(w * 0.04, 20, 44));
      const subCol = theme.dark ? 'rgba(245,239,224,.70)' : 'rgba(43,36,23,.68)';
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.fillStyle = theme.ink;
      c.font = '700 ' + Math.round(clamp(w * 0.033, 23, 36)) + 'px ' + FD;
      c.fillText('互动象限', m, m + 28);
      c.fillStyle = subCol; c.font = '500 13px ' + F;
      c.fillText('横轴 = 我发出的分 A · 纵轴 = 对方发来的分 B · 气泡越大互动分越高 · ' + items.length + ' 人', m, m + 51);
      c.fillStyle = subCol; c.font = '500 12px ' + F;
      c.fillText(this.opts.scopeInfo || '范围：全部已抓样本 · 双向优先（单向互动 ×0.5）', m, m + 69);
      if (this.opts.owner && this.opts.owner.handle) {
        c.textAlign = 'right'; c.fillStyle = theme.accent; c.font = '600 14px ' + F;
        c.fillText('@' + this.opts.owner.handle, w - m, m + 28);
      }
      this.painted = [];
      const n = items.length;
      if (!n) { c.textAlign = 'left'; c.fillStyle = subCol; c.font = '500 15px ' + F; c.fillText('暂无互动数据', m, m + 110); c.restore(); return; }
      const top = m + 92, left = m + 40, right = w - m - 8;
      const footerH = 26;
      const bottom = h - Math.max(12, m * 0.45) - footerH;
      const pw = Math.max(60, right - left), ph = Math.max(60, bottom - top);
      const A0 = [], B0 = [];
      const pts = items.map(p => {
        let a = (p.raw && p.raw.sent) || 0, b = (p.raw && p.raw.received) || 0;
        if (!a && !b) { if (p.group === 'sent') a = p.value; else if (p.group === 'received') b = p.value; else { a = p.value / 2; b = p.value / 2; } }
        A0.push(a); B0.push(b);
        return { p: p, a: a, b: b };
      });
      const niceMax = v => {
        if (!(v > 0)) return 1;
        const pw10 = Math.pow(10, Math.floor(Math.log10(v)));
        const q = v / pw10;
        return (q <= 1 ? 1 : q <= 2 ? 2 : q <= 5 ? 5 : 10) * pw10;
      };
      const maxA = niceMax(Math.max(...A0) * 1.06), maxB = niceMax(Math.max(...B0) * 1.06);
      const maxScore = Math.max(...items.map(p => p.value || 0), 0.001);
      // 绘图底
      c.fillStyle = theme.dark ? 'rgba(245,239,224,.035)' : 'rgba(43,36,23,.028)';
      c.beginPath();
      if (c.roundRect) c.roundRect(left, top, pw, ph, 16); else c.rect(left, top, pw, ph);
      c.fill();
      // 网格 & 刻度
      for (let k = 0; k <= 4; k++) {
        const gx = left + pw * k / 4, gy = bottom - ph * k / 4;
        c.lineWidth = 1;
        c.strokeStyle = theme.dark ? 'rgba(245,239,224,.09)' : 'rgba(43,36,23,.075)';
        c.beginPath(); c.moveTo(gx, top); c.lineTo(gx, bottom); c.stroke();
        c.beginPath(); c.moveTo(left, gy); c.lineTo(right, gy); c.stroke();
        c.fillStyle = subCol; c.font = '500 10px ' + F; c.textBaseline = 'alphabetic';
        c.textAlign = 'center'; c.fillText(this._fmtScore(maxA * k / 4), gx, bottom + 14);
        c.textAlign = 'right'; c.textBaseline = 'middle'; c.fillText(this._fmtScore(maxB * k / 4), left - 7, gy);
      }
      // 象限分割线（40% 处，代表“较高互动”）
      const qx = left + pw * 0.42, qy = bottom - ph * 0.42;
      c.save(); c.setLineDash([5, 5]); c.lineWidth = 1.2; c.strokeStyle = theme.dark ? 'rgba(245,239,224,.26)' : 'rgba(43,36,23,.22)';
      c.beginPath(); c.moveTo(qx, top); c.lineTo(qx, bottom); c.stroke();
      c.beginPath(); c.moveTo(left, qy); c.lineTo(right, qy); c.stroke();
      c.restore();
      c.font = '700 12px ' + F; c.fillStyle = theme.dark ? 'rgba(245,239,224,.26)' : 'rgba(43,36,23,.24)';
      c.textAlign = 'right'; c.textBaseline = 'top'; c.fillText('双向奔赴', right - 10, top + 8);
      c.textAlign = 'left'; c.fillText('对方主动', left + 10, top + 8);
      c.textBaseline = 'bottom'; c.textAlign = 'right'; c.fillText('我主动', right - 10, bottom - 8);
      c.textAlign = 'left'; c.fillText('轻互动', left + 10, bottom - 8);
      // 气泡（小的先画，大的在上）。相同的 A/B 像素坐标加一点确定性抖动，避免完全重叠
      const hash01 = (str) => { let h = 2166136261; for (let i = 0; i < str.length; i++) { h ^= str.charCodeAt(i); h = Math.imul(h, 16777619); } return (h >>> 0) / 4294967295; };
      const bubbleR = p => clamp(7 + 20 * Math.sqrt((p.value || 0) / maxScore), 7, 26);
      const bubbles = pts.slice().sort((u, v) => (u.p.value || 0) - (v.p.value || 0));
      const pos = new Map();
      bubbles.forEach(({ p, a, b }) => {
        const jx = (hash01(p.handle + '·x') - 0.5) * 13, jy = (hash01(p.handle + '·y') - 0.5) * 13;
        const x = clamp(left + pw * Math.min(1, a / maxA) + jx, left + 8, right - 8);
        const y = clamp(bottom - ph * Math.min(1, b / maxB) + jy, top + 8, bottom - 8);
        const rad = bubbleR(p);
        pos.set(p, { x: x, y: y, rad: rad });
        const gcol = (this.groupColor && this.groupColor.get(p.group)) || theme.accent;
        c.save(); c.globalAlpha = theme.dark ? 0.14 : 0.09; c.fillStyle = gcol;
        c.beginPath(); c.arc(x, y, rad + 7, 0, TAU); c.fill(); c.restore();
        c.save(); c.globalAlpha = 0.24; c.fillStyle = gcol;
        c.beginPath(); c.arc(x, y, rad, 0, TAU); c.fill(); c.restore();
        c.save(); c.globalAlpha = 0.9; c.lineWidth = 1.8; c.strokeStyle = gcol;
        c.beginPath(); c.arc(x, y, rad, 0, TAU); c.stroke(); c.restore();
        this._paintAvatar(c, p, x, y, Math.max(5, rad * 0.68), null);
        this.painted.push({ p: p, px: x, py: y, radius: rad + 2, z: 1, edge: 1, dx: 1, dy: 1, sh: 0 });
      });
      // 前 12 名标签（带简单碰撞避让：下方→上方→更远，避免相同坐标的标签叠在一起）
      const placed = [];
      const hit = (a, b) => !(a.x + a.w < b.x || b.x + b.w < a.x || a.y + a.h < b.y || b.y + b.h < a.y);
      items.slice(0, 12).forEach(p => {
        const o = pos.get(p); if (!o) return;
        const txt = this._fitName('@' + p.handle, 96, 11);
        c.save();
        c.font = '600 11px ' + F;
        const tw = Math.min(96, c.measureText(txt).width);
        const tx = clamp(o.x, left + tw / 2 + 4, right - tw / 2 - 4);
        const cands = [o.y + o.rad + 10, o.y - o.rad - 8, o.y + o.rad + 23, o.y - o.rad - 21, o.y + 2, o.y + 16];
        let ty = cands[0];
        for (const cy of cands) {
          if (cy - 7 < top + 1 || cy + 7 > bottom - 1) continue;
          const rc = { x: tx - tw / 2 - 2, y: cy - 7, w: tw + 4, h: 14 };
          if (!placed.some(r => hit(r, rc))) { ty = cy; break; }
        }
        ty = clamp(ty, top + 8, bottom - 8);
        placed.push({ x: tx - tw / 2 - 2, y: ty - 7, w: tw + 4, h: 14 });
        c.textAlign = 'center'; c.textBaseline = 'middle';
        c.lineWidth = 3; c.strokeStyle = theme.dark ? 'rgba(20,20,18,.65)' : 'rgba(250,249,245,.9)';
        c.strokeText(txt, tx, ty);
        c.fillStyle = theme.ink; c.fillText(txt, tx, ty);
        c.restore();
      });
      // 页脚图例
      const fy = h - Math.max(12, Math.round(m * 0.32));
      let fx = m;
      [['双向互动', 'mutual'], ['我发出的', 'sent'], ['对方发来的', 'received']].forEach(it => {
        const gc = (this.groupColor && this.groupColor.get(it[1])) || theme.accent;
        if (!items.some(p => p.group === it[1])) return;
        c.fillStyle = gc; c.beginPath(); c.arc(fx + 4, fy - 4, 4, 0, TAU); c.fill();
        c.fillStyle = subCol; c.font = '500 11px ' + F; c.textAlign = 'left'; c.textBaseline = 'alphabetic';
        c.fillText(it[0], fx + 12, fy);
        fx += 12 + c.measureText(it[0]).width + 14;
      });
      c.fillStyle = subCol; c.font = '500 11px ' + F;
      c.fillText('仅标注前 12 名 · 越靠右上 = 双向互动越强', fx + 2, fy);
      c.restore();
    }

    _squarify(nodes, x, y, w, h) {
      // 平衡递归切分：按数值累计到约一半切成两组，沿较长边按面积比例分割（相等分数时也会得到匀称网格，不会退化成细条）
      const out = [];
      const rec = (arr, rx, ry, rw, rh) => {
        if (!arr.length || rw <= 0.05 || rh <= 0.05) return;
        if (arr.length === 1) { out.push({ p: arr[0].p, x: rx, y: ry, w: rw, h: rh }); return; }
        const val = n => Math.max(0.0001, n.value);
        const total = arr.reduce((sum, n) => sum + val(n), 0);
        let acc = 0, cut = 1;
        for (let i = 0; i < arr.length - 1; i++) {
          acc += val(arr[i]);
          cut = i + 1;
          if (acc >= total * 0.5) break;
        }
        cut = Math.max(1, Math.min(arr.length - 1, cut));
        const first = arr.slice(0, cut), rest = arr.slice(cut);
        const sum1 = first.reduce((sum, n) => sum + val(n), 0);
        const frac = Math.max(0.08, Math.min(0.92, sum1 / total));
        if (rw >= rh) {
          const w1 = rw * frac;
          rec(first, rx, ry, w1, rh);
          rec(rest, rx + w1, ry, rw - w1, rh);
        } else {
          const h1 = rh * frac;
          rec(first, rx, ry, rw, h1);
          rec(rest, rx, ry + h1, rw, rh - h1);
        }
      };
      rec(nodes, x, y, w, h);
      return out;
    }

    _renderTreemap(c) {
      const w = this.W, h = this.H, theme = this.theme;
      c.clearRect(0, 0, w, h);
      c.save();
      c.fillStyle = theme.paper; c.fillRect(0, 0, w, h);
      const F = '"Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
      const FD = '"Newsreader","Noto Serif SC","STZhongsong","Songti SC",Georgia,serif';
      const items = this.view.slice().sort((a, b) => b.value - a.value);
      const totalN = items.length;
      const shown = items.slice(0, 36);
      const m = Math.round(clamp(w * 0.04, 20, 44));
      const subCol = theme.dark ? 'rgba(245,239,224,.70)' : 'rgba(43,36,23,.68)';
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.fillStyle = theme.ink;
      c.font = '700 ' + Math.round(clamp(w * 0.033, 23, 36)) + 'px ' + FD;
      c.fillText('互动树图', m, m + 28);
      c.fillStyle = subCol; c.font = '500 13px ' + F;
      c.fillText('面积 = 互动分占比 · 颜色 = 互动方向 · 展示前 ' + shown.length + (totalN > shown.length ? ' / 共 ' + totalN + ' 人' : ' 人'), m, m + 51);
      c.fillStyle = subCol; c.font = '500 12px ' + F;
      c.fillText(this.opts.scopeInfo || '范围：全部已抓样本 · 双向优先（单向互动 ×0.5）', m, m + 69);
      if (this.opts.owner && this.opts.owner.handle) {
        c.textAlign = 'right'; c.fillStyle = theme.accent; c.font = '600 14px ' + F;
        c.fillText('@' + this.opts.owner.handle, w - m, m + 28);
      }
      this.painted = [];
      if (!shown.length) { c.textAlign = 'left'; c.fillStyle = subCol; c.font = '500 15px ' + F; c.fillText('暂无互动数据', m, m + 110); c.restore(); return; }
      const top = m + 90, bottom = h - Math.max(14, m * 0.5) - 24;
      const rects = this._squarify(shown.map(p => ({ p: p, value: Math.max(0.001, p.value) })), m, top, w - m * 2, Math.max(80, bottom - top));
      const painted = [];
      rects.forEach((r, i) => {
        const p = r.p;
        if (!p) return;
        const x = r.x + 1.5, y = r.y + 1.5, ww = r.w - 3, hh = r.h - 3;
        if (ww < 3 || hh < 3) return;
        const gcol = (this.groupColor && this.groupColor.get(p.group)) || theme.accent;
        const rr = Math.min(10, Math.min(ww, hh) * 0.18);
        c.save();
        c.beginPath();
        if (c.roundRect) c.roundRect(x, y, ww, hh, rr); else c.rect(x, y, ww, hh);
        c.fillStyle = gcol; c.globalAlpha = theme.dark ? 0.20 : 0.15; c.fill();
        c.globalAlpha = 1; c.lineWidth = 1; c.strokeStyle = gcol; c.globalAlpha = 0.55; c.stroke();
        c.restore();
        c.save();
        c.beginPath();
        if (c.roundRect) c.roundRect(x, y, ww, hh, rr); else c.rect(x, y, ww, hh);
        c.clip();
        // 左侧色条
        c.fillStyle = gcol; c.globalAlpha = 0.9; c.fillRect(x, y, Math.min(4, ww * 0.08), hh); c.globalAlpha = 1;
        // 小编号
        if (ww >= 40 && hh >= 24) {
          c.fillStyle = subCol; c.font = '700 10px ' + F; c.textAlign = 'left'; c.textBaseline = 'top';
          c.fillText('#' + (i + 1), x + 8, y + 6);
        }
        const cxPad = x + 10, cyPad = y + (ww >= 40 && hh >= 24 ? 20 : 6);
        if (ww >= 62 && hh >= 44) {
          const rad = clamp(Math.min(ww, hh) * 0.20, 10, 22);
          const ax = x + 12 + rad, ay = y + (hh - (hh > 88 ? 18 : 0)) / 2;
          this._paintAvatar(c, p, ax, ay, rad, 'rgba(255,255,255,.75)');
          painted.push({ p: p, px: ax, py: ay, radius: rad + 2, z: 1, edge: 1, dx: 1, dy: 1, sh: 0 });
          const tx = ax + rad + 8;
          const maxTextW = Math.max(20, x + ww - tx - 8);
          c.textAlign = 'left'; c.textBaseline = 'alphabetic';
          c.fillStyle = theme.ink; c.font = '600 12px ' + F;
          c.fillText(this._fitName(p.name || p.handle, maxTextW, 12), tx, ay - 2);
          c.fillStyle = subCol; c.font = '600 11px ' + F;
          c.fillText(this._fmtScore(p.value) + ' 分', tx, ay + 12);
          if (maxTextW >= 80) {
            c.fillStyle = subCol; c.font = '500 10px ' + F;
            c.fillText(this._fitName('@' + p.handle, maxTextW, 10), tx, ay + 25);
          }
        } else if (ww >= 30 && hh >= 30) {
          const rad = clamp(Math.min(ww, hh) * 0.28, 8, 15);
          const ax = x + ww / 2, ay = y + hh / 2;
          this._paintAvatar(c, p, ax, ay, rad, 'rgba(255,255,255,.7)');
          painted.push({ p: p, px: ax, py: ay, radius: rad + 2, z: 1, edge: 1, dx: 1, dy: 1, sh: 0 });
        } else {
          painted.push({ p: p, px: x + ww / 2, py: y + hh / 2, radius: Math.max(3, Math.min(ww, hh) / 2), z: 1, edge: 1, dx: 1, dy: 1, sh: 0 });
        }
        c.restore();
      });
      this.painted = painted;
      c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = subCol; c.font = '500 11px ' + F;
      c.fillText((totalN > shown.length ? '展示前 ' + shown.length + ' / 共 ' + totalN + ' 人' : '共 ' + totalN + ' 人') + ' · 面积越大互动分越高 · 双向优先（单向互动 ×0.5）', m, h - Math.max(12, Math.round(m * 0.32)));
      c.restore();
    }

    _renderRanking(c) {
      const w = this.W, h = this.H, theme = this.theme;
      c.clearRect(0, 0, w, h);
      c.save();
      c.fillStyle = theme.paper; c.fillRect(0, 0, w, h);
      const F = '"Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
      const FD = '"Newsreader","Noto Serif SC","STZhongsong","Songti SC",Georgia,serif';
      const items = this.view.slice().sort((a, b) => b.value - a.value);
      const m = Math.round(clamp(w * 0.04, 20, 44));
      const subCol = theme.dark ? 'rgba(245,239,224,.70)' : 'rgba(43,36,23,.68)';
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.fillStyle = theme.ink;
      c.font = '700 ' + Math.round(clamp(w * 0.033, 23, 36)) + 'px ' + FD;
      c.fillText('互动榜单', m, m + 28);
      c.fillStyle = subCol; c.font = '500 13px ' + F;
      c.fillText('按 xcircle 互动分排序 · 回复3 / 引用2 / 提及1.5 / 转发1 · ' + items.length + ' 人', m, m + 51);
      c.fillStyle = subCol; c.font = '500 12px ' + F;
      c.fillText(this.opts.scopeInfo || '范围：全部已抓样本 · 30 天半衰期 · 同人同方向同日 0.7 次方', m, m + 69);
      c.fillText('分数 = (A + B) × (1 + min(A,B)/max(A,B))' + (this.opts.mutualFirst ? ' · 单向互动再 ×0.5（双向优先）' : ' · xcircle 原口径') + ' · A 我发出 / B 对方来', m, m + 87);
      if (this.opts.owner && this.opts.owner.handle) {
        c.textAlign = 'right'; c.fillStyle = theme.accent; c.font = '600 14px ' + F;
        c.fillText('@' + this.opts.owner.handle, w - m, m + 28);
      }
      const top = m + 108, bottom = h - Math.max(18, m * 0.5);
      const n = items.length;
      this.painted = [];
      if (!n) {
        c.textAlign = 'left'; c.fillStyle = subCol; c.font = '500 15px ' + F;
        c.fillText('暂无互动数据', m, top + 24);
        c.restore(); return;
      }
      // 最多 3 列；人多时由外层舞台纵向滚动（app 会把 #ball 加高到 rows*56+标题），不再压扁字号
      const cols = n <= 10 ? 1 : n <= 24 ? 2 : 3;
      const rows = Math.ceil(n / cols);
      const colGap = cols > 1 ? 24 : 0;
      const colW = (w - m * 2 - colGap * (cols - 1)) / cols;
      const rowH = Math.max(40, Math.min(56, (bottom - top) / rows));
      // 榜单是计分结果本身：无论“名字/分数/名次”开关如何，都始终显示全部信息（否则只剩色条无法核对）
      const showRank = true, showLabels = true, showCounts = true;
      const fsN = 16, fsS = 14, fsSub = 11;
      const rankW = showRank ? 34 : 0;
      const avD = 40;
      const maxVal = Math.max(0.001, items[0].value);
      const painted = [];
      items.forEach((p, i) => {
        const col = Math.floor(i / rows), row = i % rows;
        const x0 = m + col * (colW + colGap);
        const yc = top + row * rowH + rowH / 2;
        const bx = x0 + rankW, bw = colW - rankW;
        // 行底（圆角胶囊）+ 按最高分归一的比例色条
        c.fillStyle = theme.dark ? 'rgba(245,239,224,.05)' : 'rgba(43,36,23,.032)';
        c.beginPath();
        if (c.roundRect) c.roundRect(bx, yc - 24, bw, 48, 12); else c.rect(bx, yc - 24, bw, 48);
        c.fill();
        const gcol = (this.groupColor && this.groupColor.get(p.group)) || theme.accent;
        const barW = Math.max(16, bw * Math.min(1, p.value / maxVal));
        c.save(); c.globalAlpha = theme.dark ? 0.22 : 0.16; c.fillStyle = gcol;
        c.beginPath();
        if (c.roundRect) c.roundRect(bx, yc - 24, barW, 48, 12); else c.rect(bx, yc - 24, barW, 48);
        c.fill(); c.restore();
        // 名次（两位数完整显示）
        if (showRank) {
          c.textAlign = 'left'; c.textBaseline = 'middle';
          c.fillStyle = i < 3 ? theme.accent : (theme.dark ? 'rgba(245,239,224,.52)' : 'rgba(43,36,23,.42)');
          c.font = (i < 3 ? '700 ' : '600 ') + (i < 3 ? 19 : 17) + 'px ' + F;
          c.fillText(String(i + 1).padStart(2, '0'), x0 + 1, yc + 1);
        }
        // 头像
        const avX = bx + 4 + avD / 2;
        this._paintAvatar(c, p, avX, yc, avD / 2, (this.groupColor && this.groupColor.get(p.group)) || null);
        painted.push({ p: p, px: avX, py: yc, radius: avD / 2, z: 1, edge: 1, dx: 1, dy: 1, sh: 0 });
        const tx = avX + avD / 2 + 10;
        const textRight = bx + bw - 10;
        c.textBaseline = 'middle';
        const scoreTxt = this._fmtScore(p.value) + ' 分';
        if (showLabels) {
          // 第一行：名字（左） + 分数（右，预留 68px）
          c.textAlign = 'left'; c.fillStyle = theme.ink; c.font = '600 ' + fsN + 'px ' + F;
          c.fillText(this._fitName(p.name || p.handle, Math.max(24, textRight - tx - (showCounts ? 68 : 0)), fsN), tx, yc - 10);
          // 第二行：@handle（左） + 发出/收到（右）
          if (showCounts) {
            c.font = '600 ' + fsSub + 'px ' + F;
            const sub = '发 ' + this._fmtScore(p.raw && p.raw.sent) + ' · 收 ' + this._fmtScore(p.raw && p.raw.received);
            c.textAlign = 'right'; c.fillStyle = subCol;
            c.fillText(sub, textRight + 2, yc + 12);
            const sw = c.measureText(sub).width;
            const gtxt = p.group === 'mutual' ? '双向 · ' : (p.group === 'sent' ? '我发出 · ' : '对方发来 · ');
            c.textAlign = 'left';
            c.fillText(this._fitName(gtxt + '@' + p.handle, Math.max(24, textRight - tx - sw - 10), fsSub), tx, yc + 12);
          } else {
            c.font = '500 ' + fsSub + 'px ' + F; c.fillStyle = subCol;
            const gtxt2 = p.group === 'mutual' ? '双向 · ' : (p.group === 'sent' ? '我发出 · ' : '对方发来 · ');
            c.fillText(this._fitName(gtxt2 + '@' + p.handle, Math.max(24, textRight - tx), fsSub), tx, yc + 12);
          }
        }
        if (showCounts) {
          c.textAlign = 'right'; c.fillStyle = theme.ink; c.font = '700 ' + fsS + 'px ' + F;
          c.fillText(scoreTxt, textRight + 2, showLabels ? yc - 10 : yc);
        }
      });
      this.painted = painted;
      c.restore();
    }

    _renderBubble(c) {
      const w = this.W, h = this.H, theme = this.theme;
      c.clearRect(0, 0, w, h);
      c.save();
      c.fillStyle = theme.paper; c.fillRect(0, 0, w, h);
      const F = '"Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
      const FD = '"Newsreader","Noto Serif SC","STZhongsong","Songti SC",Georgia,serif';
      const items = this.view.slice().sort((a, b) => b.value - a.value);
      const subCol = theme.dark ? 'rgba(245,239,224,.70)' : 'rgba(43,36,23,.68)';
      const m = Math.round(clamp(w * 0.04, 20, 44));
      // 左侧信息栏
      const sideW = Math.min(236, Math.max(158, w * 0.21));
      c.textAlign = 'left'; c.textBaseline = 'alphabetic'; c.fillStyle = theme.ink;
      c.font = '700 ' + Math.round(clamp(w * 0.030, 22, 32)) + 'px ' + F;
      c.fillText('互动气泡', m, m + 28);
      c.fillStyle = subCol; c.font = '500 12.5px ' + F;
      c.fillText('气泡越大 · 互动分越高', m, m + 50);
      const totalScore = items.reduce(function (s, p) { return s + p.value; }, 0);
      const mutual = items.filter(function (p) { return p.group === 'mutual'; }).length;
      let sy = m + 92;
      [['互动人数', String(items.length)], ['双向互动', String(mutual)], ['互动总分', this._fmtScore(totalScore)]].forEach(function (row) {
        c.fillStyle = subCol; c.font = '500 12px ' + F; c.fillText(row[0], m, sy);
        c.fillStyle = theme.ink; c.font = '700 23px ' + F; c.fillText(row[1], m, sy + 27);
        sy += 60;
      });
      // 图例（底部）
      const gl = this.opts.groupLabels || {};
      const groups = (this.groups && this.groups.length ? this.groups : ['default']);
      let ly = h - m - (groups.length - 1) * 18;
      groups.slice().reverse().forEach((g) => {
        c.beginPath(); c.arc(m + 5, ly - 4, 5, 0, TAU);
        c.fillStyle = (this.groupColor && this.groupColor.get(g)) || theme.accent; c.fill();
        c.textAlign = 'left'; c.fillStyle = subCol; c.font = '500 12px ' + F;
        c.fillText(gl[g] || g, m + 16, ly);
        ly += 18;
      });
      const areaX = m + sideW + 18, areaY = m * 0.6, areaW = w - areaX - m, areaH = h - areaY - m * 0.6;
      const n = items.length;
      this.painted = [];
      if (!n || areaW < 120) { c.fillStyle = subCol; c.font = '500 14px ' + F; c.fillText('暂无互动数据', areaX, m + 30); c.restore(); return; }
      const maxV = Math.max(0.001, items[0].value);
      let sumR2 = 0, sumR = 0;
      const ratios = items.map(function (p) { const rr = Math.sqrt(Math.max(0.05, p.value) / maxV); sumR2 += rr * rr; sumR += rr; return rr; });
      // 目标填充面积约 34%，并结合总数限制最大半径
      let base = Math.sqrt(areaW * areaH * 0.34 / (Math.PI * Math.max(0.05, sumR2)));
      base = Math.min(base, areaH * 0.22, areaW * 0.22);
      base = Math.max(base, 11);
      const cx0 = areaX + areaW / 2, cy0 = areaY + areaH / 2;
      const nodes = items.map(function (p, i) {
        const r = Math.max(9, base * ratios[i]);
        const band = Math.min(areaW, areaH) * 0.32 * Math.sqrt(n <= 1 ? 0 : i / n);
        const a = i * 2.39996323;
        return { p: p, r: r, x: cx0 + Math.cos(a) * band, y: cy0 + Math.sin(a) * band };
      });
      // 碰撞松弛（静态视图只渲染一次，160 次迭代足够稳）
      const lblH = this.opts.showLabels !== false ? 17 : 0;
      for (let it = 0; it < 180; it++) {
        for (let i = 0; i < n; i++) {
          const A = nodes[i];
          for (let j = i + 1; j < n; j++) {
            const B = nodes[j];
            let dx = B.x - A.x, dy = B.y - A.y;
            let d = Math.hypot(dx, dy) || 0.001;
            const minD = A.r + B.r + 2;
            if (d < minD) {
              const push = (minD - d) * 0.5; dx /= d; dy /= d;
              A.x -= dx * push; A.y -= dy * push; B.x += dx * push; B.y += dy * push;
            }
          }
        }
        for (let i = 0; i < n; i++) {
          const o = nodes[i];
          o.x = clamp(o.x, areaX + o.r + 1, areaX + areaW - o.r - 1);
          o.y = clamp(o.y, areaY + o.r + 1, areaY + areaH - o.r - lblH - 16);
        }
      }
      // 按半径从小到大画，大的在上层更清晰
      const order = nodes.map(function (_, i) { return i; }).sort(function (a, b) { return nodes[a].r - nodes[b].r; });
      const painted = [];
      order.forEach((idx) => {
        const o = nodes[idx], p = o.p;
        const ring = (this.groupColor && this.groupColor.get(p.group)) || null;
        c.save();
        c.shadowColor = theme.dark ? 'rgba(0,0,0,.45)' : 'rgba(60,45,25,.20)';
        c.shadowBlur = 14; c.shadowOffsetY = 4;
        c.beginPath(); c.arc(o.x, o.y, o.r, 0, TAU); c.fillStyle = theme.tile || '#e9e1d2'; c.fill();
        c.restore();
        this._paintAvatar(c, p, o.x, o.y, o.r, ring);
        const small = o.r < 22; // 小气泡不画文字，避免标签互相压住
        if (this.opts.showLabels !== false && !small) {
          const fs = clamp(o.r * 0.31, 9.5, 15);
          c.textAlign = 'center'; c.textBaseline = 'middle';
          c.font = '600 ' + fs.toFixed(1) + 'px ' + F;
          const nm = this._fitName(p.name || p.handle, Math.max(24, o.r * 2.7), fs);
          const tw = c.measureText(nm).width;
          const ty = o.y + o.r + fs * 0.82 + 2;
          c.fillStyle = theme.paper; c.globalAlpha = 0.86;
          c.fillRect(o.x - tw / 2 - 3, ty - fs * 0.68, tw + 6, fs * 1.36);
          c.globalAlpha = 1; c.fillStyle = theme.ink;
          c.fillText(nm, o.x, ty);
        }
        if (this.opts.showCounts !== false && !small) {
          const fs2 = clamp(o.r * 0.24, 8.5, 11.5);
          const ty2 = o.y + o.r + (this.opts.showLabels !== false ? Math.max(15, clamp(o.r * 0.31, 9.5, 15) * 1.64 + 6) : 10) + fs2 * 0.2;
          c.font = '600 ' + fs2.toFixed(1) + 'px ' + F; c.textAlign = 'center'; c.textBaseline = 'middle';
          const txt = this._fmtScore(p.value) + ' 分';
          const tw2 = c.measureText(txt).width;
          c.fillStyle = theme.paper; c.globalAlpha = 0.86; c.fillRect(o.x - tw2 / 2 - 3, ty2 - fs2 * 0.68, tw2 + 6, fs2 * 1.36); c.globalAlpha = 1;
          c.fillStyle = theme.dark ? 'rgba(245,239,224,.78)' : 'rgba(43,36,23,.72)';
          c.fillText(txt, o.x, ty2);
        }
        painted.push({ p: p, px: o.x, py: o.y, radius: o.r, z: 1, edge: 1, dx: 1, dy: 1, sh: 0 });
      });
      this.painted = painted;
      c.restore();
    }

    _renderRecap(c) {
      const w = this.W, h = this.H, theme = this.theme;
      c.clearRect(0, 0, w, h);
      c.save();
      c.fillStyle = theme.paper; c.fillRect(0, 0, w, h);
      const F = '"Poppins","Noto Sans SC","PingFang SC","Microsoft YaHei",sans-serif';
      const FD = '"Newsreader","Noto Serif SC","STZhongsong","Songti SC",Georgia,serif';
      const items = this.view.slice().sort((a, b) => b.value - a.value);
      const subCol = theme.dark ? 'rgba(245,239,224,.70)' : 'rgba(43,36,23,.68)';
      const m = Math.round(clamp(w * 0.04, 20, 46));
      const owner = this.opts.owner || {};
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.fillStyle = theme.ink;
      c.font = '700 ' + Math.round(clamp(w * 0.034, 24, 36)) + 'px ' + F;
      c.fillText('互动星球 · 回顾', m, m + 34);
      c.fillStyle = subCol; c.font = '500 13px ' + F;
      c.fillText('@' + (owner.handle || '') + ' 的互动圈', m, m + 58);
      c.textAlign = 'right'; c.fillStyle = theme.accent; c.font = '600 13px ' + F;
      c.fillText('按互动分排序', w - m, m + 34);
      const cardX = m, cardY = m + 80, cardW = w - m * 2, cardH = h - cardY - m;
      c.save();
      c.shadowColor = theme.dark ? 'rgba(0,0,0,.4)' : 'rgba(60,45,25,.16)';
      c.shadowBlur = 30; c.shadowOffsetY = 10;
      c.beginPath();
      if (c.roundRect) c.roundRect(cardX, cardY, cardW, cardH, 24); else c.rect(cardX, cardY, cardW, cardH);
      c.fillStyle = theme.dark ? 'rgba(255,255,255,.045)' : '#fffdf8'; c.fill();
      c.restore();
      this.painted = [];
      if (!items.length) {
        c.fillStyle = subCol; c.font = '500 15px ' + F; c.textAlign = 'center';
        c.fillText('暂无互动数据', w / 2, cardY + cardH / 2);
        c.restore(); return;
      }
      c.save();
      c.beginPath();
      if (c.roundRect) c.roundRect(cardX, cardY, cardW, cardH, 24); else c.rect(cardX, cardY, cardW, cardH);
      c.clip();
      const cx = cardX + cardW / 2;
      const n = items.length;
      const showLabels = this.opts.showLabels !== false;
      const showCounts = this.opts.showCounts !== false;
      const painted = [];
      const champ = items[0];
      // 冠军与迷你头像行的纵向空间都按卡片高度比例计算，矮舞台（560px）也不会互相压住
      const heroR = Math.min(cardH * 0.20, cardW * 0.095, 92);
      const heroY = cardY + cardH * 0.265;
      // 冠军背光
      const halo = c.createRadialGradient(cx, heroY, heroR * 0.6, cx, heroY, heroR * 1.9);
      halo.addColorStop(0, theme.dark ? 'rgba(214,134,106,.22)' : 'rgba(214,134,106,.20)');
      halo.addColorStop(1, 'rgba(214,134,106,0)');
      c.fillStyle = halo; c.beginPath(); c.arc(cx, heroY, heroR * 1.9, 0, TAU); c.fill();
      this._paintAvatar(c, champ, cx, heroY, heroR, (this.groupColor && this.groupColor.get(champ.group)) || theme.accent);
      if (this.opts.showRank !== false) this._drawRankBadge(c, cx + heroR * 0.72, heroY - heroR * 0.72, Math.max(11, heroR * 0.26), 1, 1);
      painted.push({ p: champ, px: cx, py: heroY, radius: heroR, z: 1, edge: 1, dx: 1, dy: 1, sh: 0 });
      c.textAlign = 'center'; c.textBaseline = 'alphabetic';
      if (showLabels) {
        c.fillStyle = theme.ink;
        c.font = '700 ' + Math.round(clamp(w * 0.030, 22, 34)) + 'px ' + F;
        c.fillText(this._fitName(champ.name || champ.handle, cardW * 0.6, 28), cx, heroY + heroR + 32);
        c.fillStyle = subCol; c.font = '500 13px ' + F;
        c.fillText('@' + champ.handle + ' · 最常互动', cx, heroY + heroR + 53);
      }
      if (showCounts) {
        c.fillStyle = theme.accent; c.font = '700 22px ' + F;
        c.fillText(this._fmtScore(champ.value) + ' 分', cx, heroY + heroR + (showLabels ? 84 : 34));
      }
      // 第 2 / 3 名
      const sideR = heroR * 0.56;
      const sideY = Math.min(heroY + heroR * 0.62, cardY + cardH - (cardH < 460 ? 176 : 196));
      [[1, cardX + cardW * 0.20, '亚军'], [2, cardX + cardW * 0.80, '季军']].forEach((conf) => {
        const p = items[conf[0]]; if (!p) return;
        const ox = conf[1], oy = sideY;
        const halo2 = c.createRadialGradient(ox, oy, sideR * 0.6, ox, oy, sideR * 1.8);
        halo2.addColorStop(0, 'rgba(201,100,66,.15)'); halo2.addColorStop(1, 'rgba(201,100,66,0)');
        c.fillStyle = halo2; c.beginPath(); c.arc(ox, oy, sideR * 1.8, 0, TAU); c.fill();
        this._paintAvatar(c, p, ox, oy, sideR, (this.groupColor && this.groupColor.get(p.group)) || null);
        if (this.opts.showRank !== false) this._drawRankBadge(c, ox + sideR * 0.72, oy - sideR * 0.72, Math.max(8, sideR * 0.28), conf[0] + 1, 1);
        painted.push({ p: p, px: ox, py: oy, radius: sideR, z: 1, edge: 1, dx: 1, dy: 1, sh: 0 });
        c.textAlign = 'center';
        if (showLabels) {
          c.fillStyle = theme.ink; c.font = '600 14.5px ' + F;
          c.fillText(this._fitName(p.name || p.handle, cardW * 0.26, 14.5), ox, oy + sideR + 22);
        }
        if (showCounts) {
          c.fillStyle = theme.accent; c.font = '600 12.5px ' + F;
          c.fillText(this._fmtScore(p.value) + ' 分', ox, oy + sideR + (showLabels ? 40 : 22));
        }
      });
      // 4 名以后：迷你头像一排（最多 11 个）
      const rest = items.slice(3, 14);
      if (rest.length) {
        const rowY = cardY + cardH - 86;
        const rr = Math.min(cardH < 460 ? 20 : 24, Math.max(13, (cardW - 120) / (rest.length * 2.5)));
        const step = Math.min(86, (cardW - m * 2) / Math.max(1, rest.length));
        const x0 = cx - step * (rest.length - 1) / 2;
        rest.forEach(function (p, i) {
          const ox = x0 + i * step;
          this._paintAvatar(c, p, ox, rowY, rr, (this.groupColor && this.groupColor.get(p.group)) || null);
          painted.push({ p: p, px: ox, py: rowY, radius: rr, z: 1, edge: 1, dx: 1, dy: 1, sh: 0 });
          if (showLabels) {
            c.fillStyle = theme.ink; c.font = '600 11.5px ' + F; c.textAlign = 'center';
            c.fillText(this._fitName(p.name || p.handle, step - 8, 11.5), ox, rowY + rr + 17);
          }
        }, this);
      }
      // 底部统计条
      const totalScore = items.reduce(function (s, p) { return s + p.value; }, 0);
      const mutual = items.filter(function (p) { return p.group === 'mutual'; }).length;
      c.textAlign = 'left'; c.textBaseline = 'alphabetic';
      c.fillStyle = subCol; c.font = '500 12.5px ' + F;
      c.fillText(items.length + ' 人互动 · 双向 ' + mutual + ' 人 · 总分 ' + this._fmtScore(totalScore), cardX + 24, cardY + cardH - 22);
      c.textAlign = 'right'; c.fillStyle = theme.accent; c.font = '600 12.5px ' + F;
      c.fillText('@' + (owner.handle || ''), cardX + cardW - 24, cardY + cardH - 22);
      c.restore();
      this.painted = painted;
      c.restore();
    }

    _renderMosaic(c) {
      const w = this.W, h = this.H;
      c.clearRect(0, 0, w, h);
      c.save();
      c.fillStyle = this.theme.paper;
      c.fillRect(0, 0, w, h);
      const ratio = this._ratioOf(this.opts.mosaicRatio);
      const m = Math.max(8, Math.min(w, h) * 0.04);
      let pw = w - m * 2, ph = pw * ratio[1] / ratio[0];
      if (h > w * 1.12) {
        // 多人滚动大画布（app 为拼图人数多时把 #ball 加高）：铺满整幅高度，头像保持大尺寸可读
        pw = w - m * 2; ph = h - m * 2;
      } else if (ph > h - m * 2) { ph = h - m * 2; pw = ph * ratio[0] / ratio[1]; }
      const px = (w - pw) / 2, py = (h - ph) / 2;
      c.save();
      c.shadowColor = 'rgba(50,35,15,.18)';
      c.shadowBlur = 26;
      c.shadowOffsetY = 8;
      this._mosaicRound(c, px, py, pw, ph, 18);
      c.fillStyle = this.theme.paper;
      c.fill();
      c.restore();
      c.save();
      this._mosaicRound(c, px, py, pw, ph, 18);
      c.clip();
      c.translate(px, py);
      const items = this.view.slice().sort((a, b) => b.value - a.value);
      const painted = this._drawMosaic(c, pw, ph, items, {
        gap: clamp((this.opts.mosaicGap == null ? 12 : this.opts.mosaicGap) / 420, 0, 0.1),
        labels: this.opts.showLabels === true,
        counts: this.opts.showCounts === true,
        shape: this.opts.mosaicShape || 'rounded',
        cols: this.opts.mosaicCols || undefined,
      });
      c.restore();
      this.painted = (painted || []).map(o => Object.assign({}, o, { px: o.px + px, py: o.py + py }));
      c.restore();
    }
    _mosaicCanvas(scale) {
      const ratio = this._ratioOf(this.opts.mosaicRatio);
      const width = Math.max(600, Math.round(800 * (scale || 2)));
      const height = Math.round(width * ratio[1] / ratio[0]);
      const c = document.createElement('canvas');
      c.width = width;
      c.height = height;
      const g = c.getContext('2d');
      const items = this.view.slice().sort((a, b) => b.value - a.value);
      this._drawMosaic(g, width, height, items, {
        gap: clamp((this.opts.mosaicGap == null ? 12 : this.opts.mosaicGap) / 420, 0, 0.1),
        labels: this.opts.showLabels === true,
        counts: this.opts.showCounts === true,
        shape: this.opts.mosaicShape || 'rounded',
        cols: this.opts.mosaicCols || undefined,
      });
      return c;
    }
    exportMosaic(opts = {}) {
      const name = (opts.filename || 'avatar-mosaic') + '.png';
      try {
        const ratio = this._ratioOf(opts.ratio || this.opts.mosaicRatio);
        const width = Math.max(600, Math.min(4096, opts.width || 1600));
        const height = Math.round(width * ratio[1] / ratio[0]);
        const c = document.createElement('canvas');
        c.width = width;
        c.height = height;
        const g = c.getContext('2d');
        const items = (opts.items || this.view).slice().sort((a, b) => b.value - a.value);
        this._drawMosaic(g, width, height, items, {
          gap: clamp((opts.gap == null ? this.opts.mosaicGap : opts.gap) / 420, 0, 0.1),
          labels: opts.labels !== false && this.opts.showLabels === true,
          counts: opts.counts !== false && this.opts.showCounts === true,
          shape: opts.shape || this.opts.mosaicShape || 'rounded',
          cols: opts.cols || this.opts.mosaicCols || undefined,
        });
        const url = c.toDataURL('image/png');
        if (opts.download !== false) {
          const a = document.createElement('a');
          a.href = url;
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
        if (opts.returnDataUrl || opts.download === false) return url;
      } catch (err) {
        this._exportError(err);
      }
      return null;
    }

    /* ── 导出 ── */
    _composePNG(scale) {
      if (this.opts.layoutMode === 'mosaic') return this._mosaicCanvas(scale);
      const w = this.W, h = this.H;
      const c = document.createElement('canvas');
      c.width = Math.round(w * scale);
      c.height = Math.round(h * scale);
      const g = c.getContext('2d');
      g.scale(scale, scale);
      g.fillStyle = this.theme.paper;
      g.fillRect(0, 0, w, h);
      g.drawImage(this.sky, 0, 0, w, h);
      if (this._glLayerOn && this._glCanvas) g.drawImage(this._glCanvas, 0, 0, w, h);
      g.drawImage(this.canvas, 0, 0, w, h);
      return c;
    }

    exportPNG(opts = {}) {
      const name = (opts.filename || 'avatar-sphere') + '.png';
      try {
        const c = this._composePNG(opts.scale || 2);
        const url = c.toDataURL('image/png');
        if (opts.download !== false) {
          const a = document.createElement('a');
          a.href = url;
          a.download = name;
          document.body.appendChild(a);
          a.click();
          a.remove();
        }
        if (opts.returnDataUrl || opts.download === false) return url;
      } catch (err) {
        this._exportError(err);
      }
      return null;
    }

    /* 返回 PNG Blob，供复制图片 / 分享使用；受 CORS 污染时返回 null */
    exportBlob(opts = {}) {
      return new Promise(resolve => {
        let c;
        try { c = this._composePNG(opts.scale || 2); } catch (err) { this._exportError(err); resolve(null); return; }
        try {
          c.toBlob(blob => { if (!blob) this._exportError(new Error('EMPTY_PNG')); resolve(blob || null); }, 'image/png');
        } catch (err) { this._exportError(err); resolve(null); }
      });
    }

    _exportError(err) {
      if (this.toast) { this.toast.textContent = this.labels.noCors; this.toast.hidden = false; }
      this.host.dispatchEvent(new CustomEvent('sphere:error', { detail: err }));
    }
    /* 导出方图：正常米黄背景（跟随当前主题 theme.paper）+ 当前视图的方形裁切，保留名字/分数/名次等所有已勾选显示项。 */
    _paintExportFrame(c, size) {
      c.setTransform(1, 0, 0, 1, 0, 0);
      c.globalAlpha = 1;
      c.fillStyle = this.theme.paper;
      c.fillRect(0, 0, size, size);
      const side = Math.min(this.W, this.H);
      const sx = Math.max(0, Math.min(this.W - side, this.cx - side / 2));
      const sy = Math.max(0, Math.min(this.H - side, this.cy - side / 2));
      const dpr = this.dpr || 1;
      c.save();
      c.imageSmoothingEnabled = true;
      c.imageSmoothingQuality = 'high';
      if (!(this._gl && !this._glLost && !this._glFail)) c.drawImage(this.sky, sx * dpr, sy * dpr, side * dpr, side * dpr, 0, 0, size, size);
      if (this._glLayerOn && this._glCanvas) c.drawImage(this._glCanvas, sx * dpr, sy * dpr, side * dpr, side * dpr, 0, 0, size, size);
      c.drawImage(this.canvas, sx * dpr, sy * dpr, side * dpr, side * dpr, 0, 0, size, size);
      c.restore();
    }

    /* 录制视频：参考成片规格——1080×1080、30fps、默认 16 秒无死角一整圈（pathRotation 与参考实现一致），首尾姿态相同可循环。
       返回 Promise<Blob|null>。opts: { duration, fps, scale, bitsPerSecond, onProgress } */
    exportVideo(opts = {}) {
      if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
        return this._encodeOrbit(opts).catch(() => this._recordOrbit(opts));
      }
      return this._recordOrbit(opts);
    }

    async _encodeOrbit(opts) {
      if (this._recording || !this.W || !this.H) return null;
      const fps = opts.fps || 30;
      const duration = opts.duration || 16; // 参考成片：16 秒一整圈循环
      const count = Math.max(2, Math.round(duration * fps));
      const scale = opts.scale || 2;
      const square = this.opts.layoutMode === 'sphere';
      const q0 = this.orientation.slice(), zoom = this.zoom, prevRingSpin = this.ringSpin;
      const base = this._initial(this.view.length);
      const c = document.createElement('canvas');
      // 星球视图输出参考成片同款 1080×1080 方形；圆环视图维持舞台比例
      c.width = square ? 1080 : Math.max(2, Math.round(this.W * scale / 2) * 2);
      c.height = square ? 1080 : Math.max(2, Math.round(this.H * scale / 2) * 2);
      const g = c.getContext('2d', { alpha: false });
      const frames = [];
      let failure, encoder;
      const prevClean = this._exportClean;
      this._recording = true;
      this._exportClean = false; // 成片不画名字/名次徽章等交互层（与参考 square() 的 render(interact=false) 一致）
      try {
        const config = { codec: 'vp8', width: c.width, height: c.height, framerate: fps,
          bitrate: opts.bitsPerSecond || 8e6, hardwareAcceleration: 'prefer-software' };
        if (!(await VideoEncoder.isConfigSupported(config)).supported) throw new Error('NO_VP8');
        encoder = new VideoEncoder({ output: chunk => {
          const data = new Uint8Array(chunk.byteLength);
          chunk.copyTo(data);
          frames.push({ data, ms: Math.round(chunk.timestamp / 1000), key: chunk.type === 'key' });
        }, error: err => { failure = err; } });
        encoder.configure(config);
        const keyInterval = Math.max(1, Math.round(fps * 2));
        for (let i = 0; i < count; i++) {
          if (failure || this.destroyed) throw failure || new Error('DESTROYED');
          const t = i / count, yaw = TAU * t;
          if (this.opts.layoutMode === 'rings') this.ringSpin = prevRingSpin + TAU * t;
          else this.orientation = qMul(this._pathRotation(yaw, this.view.length), base);
          this.zoom = zoom;
          this._render();
          g.setTransform(1, 0, 0, 1, 0, 0);
          if (square) {
            this._paintExportFrame(g, 1080);
          } else {
            g.fillStyle = this.theme.paper;
            g.fillRect(0, 0, c.width, c.height);
            g.drawImage(this.sky, 0, 0, c.width, c.height);
            if (this._glLayerOn && this._glCanvas) g.drawImage(this._glCanvas, 0, 0, c.width, c.height);
            g.drawImage(this.canvas, 0, 0, c.width, c.height);
          }
          const frame = new VideoFrame(c, { timestamp: Math.round(i * 1e6 / fps), duration: Math.round(1e6 / fps) });
          try { encoder.encode(frame, { keyFrame: i % keyInterval === 0 }); } finally { frame.close(); }
          if (i % 4 === 3) await new Promise(resolve => setTimeout(resolve, 0));
          while (encoder.encodeQueueSize > 8 && !failure) await new Promise(resolve => setTimeout(resolve, 8));
          if (opts.onProgress) opts.onProgress(t);
        }
        await encoder.flush();
        if (failure || frames.length !== count) throw failure || new Error('INCOMPLETE_VIDEO');
        return this._orbitWebM(frames, c.width, c.height, fps);
      } finally {
        if (encoder && encoder.state !== 'closed') encoder.close();
        this.orientation = q0;
        this.zoom = zoom;
        this.ringSpin = prevRingSpin;
        this._recording = false;
        this._exportClean = prevClean;
        this.dirty = true;
      }
    }

    _orbitWebM(frames, width, height, fps) {
      // WebM: one VP8 track, millisecond timecodes, and a cluster per keyframe.
      const bytes = (...values) => Uint8Array.from(values);
      const uint = (n, size = 1) => {
        const a = new Uint8Array(size);
        for (let i = size - 1; i >= 0; i--) { a[i] = n % 256; n = Math.floor(n / 256); }
        return a;
      };
      const str = s => new TextEncoder().encode(s);
      const element = (id, ...parts) => {
        const size = parts.reduce((n, part) => n + (part.size ?? part.byteLength), 0);
        let length = 1;
        while (size >= 2 ** (7 * length) - 1) length++;
        return new Blob([uint(id, Math.ceil(id.toString(16).length / 2)), uint(size + 2 ** (7 * length), length), ...parts]);
      };
      const num = (id, n, length) => element(id, uint(n, length));
      const text = (id, value) => element(id, str(value));
      const header = element(0x1a45dfa3, num(0x4286, 1), num(0x42f7, 1), num(0x42f2, 4), num(0x42f3, 8), text(0x4282, 'webm'), num(0x4287, 2), num(0x4285, 2));
      const duration = new ArrayBuffer(8);
      new DataView(duration).setFloat64(0, frames.length * 1000 / fps);
      const info = element(0x1549a966, num(0x2ad7b1, 1000000, 3), element(0x4489, duration), text(0x4d80, 'Orbit'), text(0x5741, 'Orbit'));
      const tracks = element(0x1654ae6b, element(0xae, num(0xd7, 1), num(0x73c5, 1), num(0x83, 1), text(0x86, 'V_VP8'), num(0x23e383, Math.round(1e9 / fps), 4), element(0xe0, num(0xb0, width, 2), num(0xba, height, 2))));
      const clusters = [];
      let blocks = [], base = 0;
      for (const frame of frames) {
        if (frame.key && blocks.length) { clusters.push(element(0x1f43b675, num(0xe7, base, 4), ...blocks)); blocks = []; }
        if (!blocks.length) base = frame.ms;
        const delta = frame.ms - base;
        blocks.push(element(0xa3, bytes(0x81, delta >> 8, delta & 255, frame.key ? 0x80 : 0), frame.data));
      }
      if (blocks.length) clusters.push(element(0x1f43b675, num(0xe7, base, 4), ...blocks));
      return new Blob([header, element(0x18538067, info, tracks, ...clusters)], { type: 'video/webm' });
    }

    _recordOrbit(opts) {
      return new Promise((resolve) => {
        if (this._recording) { resolve(null); return; }
        if (typeof MediaRecorder === 'undefined' || !this.canvas.captureStream) {
          this.host.dispatchEvent(new CustomEvent('sphere:error', { detail: new Error('NO_RECORDER') }));
          resolve(null);
          return;
        }
        const fps = opts.fps || 30;
        const scale = opts.scale || 2;
        const dur = opts.duration || 16; // 参考成片：16 秒一整圈循环
        const square = this.opts.layoutMode === 'sphere';
        const w = this.W, h = this.H;
        const c = document.createElement('canvas');
        c.width = square ? 1080 : Math.round(w * scale);
        c.height = square ? 1080 : Math.round(h * scale);
        c.style.cssText = 'position:fixed;left:0;top:0;width:2px;height:2px;opacity:.01;pointer-events:none;z-index:-1';
        document.body.appendChild(c);
        const g = c.getContext('2d');
        const q0 = this.orientation.slice();
        const base = this._initial(this.view.length);
        const zoom = this.zoom;
        const prevRingSpin = this.ringSpin;
        const prevRun = this.run;
        const prevClean = this._exportClean;
        this._recording = true;
        this._exportClean = false;
        this.focus = null;
        this.velocity = [0, 0];

        let stream;
        try { stream = c.captureStream(fps); } catch (err) {
          this._recording = false;
          this.host.dispatchEvent(new CustomEvent('sphere:error', { detail: err }));
          resolve(null);
          return;
        }
        const mimes = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
        const mime = mimes.find(m => typeof MediaRecorder.isTypeSupported === 'function' && MediaRecorder.isTypeSupported(m)) || '';
        let rec;
        try {
          rec = new MediaRecorder(stream, Object.assign({ videoBitsPerSecond: opts.bitsPerSecond || 8e6 }, mime ? { mimeType: mime } : {}));
        } catch (err) {
          this._recording = false;
          try { stream.getTracks().forEach(t => t.stop()); } catch (e) { /* 忽略 */ }
          this.host.dispatchEvent(new CustomEvent('sphere:error', { detail: err }));
          resolve(null);
          return;
        }

        const chunks = [];
        rec.ondataavailable = (e) => { if (e.data && e.data.size) chunks.push(e.data); };
        const finish = (ok) => {
          this._recording = false;
          this._exportClean = prevClean;
          this.orientation = q0;
          this.zoom = zoom;
          this.ringSpin = prevRingSpin;
          this.run = prevRun;
          this.dirty = true;
          try { stream.getTracks().forEach(t => t.stop()); } catch (e) { /* 忽略 */ }
          try { c.remove(); } catch (e) { /* 忽略 */ }
          const blob = new Blob(chunks, { type: rec.mimeType || mime || 'video/webm' });
          resolve(ok && blob.size > 1000 ? blob : null);
        };
        rec.onstop = () => finish(true);
        rec.onerror = () => finish(false);

        const draw = () => {
          g.setTransform(1, 0, 0, 1, 0, 0);
          if (square) {
            this._paintExportFrame(g, 1080);
          } else {
            g.fillStyle = this.theme.paper;
            g.fillRect(0, 0, c.width, c.height);
            g.drawImage(this.sky, 0, 0, c.width, c.height);
            if (this._glLayerOn && this._glCanvas) g.drawImage(this._glCanvas, 0, 0, c.width, c.height);
            g.drawImage(this.canvas, 0, 0, c.width, c.height);
          }
        };

        // 首帧（球体导出从标准姿态开始，保证整圈覆盖所有头像）
        this.orientation = this.opts.layoutMode === 'rings' ? q0 : base;
        this._render();
        draw();
        rec.start();
        const t0 = performance.now();
        const tick = (now) => {
          const t = clamp((now - t0) / 1000 / dur, 0, 1);
          const yaw = TAU * t;
          const path = this._pathRotation(yaw, this.view.length);
          this.zoom = zoom;
          if (this.opts.layoutMode === 'rings') this.ringSpin = t >= 1 ? prevRingSpin : prevRingSpin + TAU * t;
          else this.orientation = qMul(path, base);
          this._render();
          draw();
          if (opts.onProgress) opts.onProgress(t);
          if (t < 1) {
            requestAnimationFrame(tick);
          } else {
            this.orientation = this.opts.layoutMode === 'rings' ? q0 : base;
            this.zoom = zoom;
            this.ringSpin = prevRingSpin;
            this._render();
            draw();
            setTimeout(() => { try { rec.stop(); } catch (e) { finish(false); } }, 120);
          }
        };
        requestAnimationFrame(tick);
      });
    }

    /* ── GIF 导出：默认 16 秒无死角一整圈（参考 pathRotation），纯前端编码，无外部依赖 ──
       返回 Promise<{ blob, width, height, frames, fps, duration, bytes, colors }>
       opts: { size, fps, duration, onProgress } */
    async exportGif(opts = {}) {
      if (this._recording || !this.W || !this.H) return null;
      if (['mosaic', 'ranking', 'bubble', 'recap', 'funnel', 'bars', 'scatter', 'treemap'].indexOf(this.opts.layoutMode) >= 0) throw new Error('该视图是静态版面，请使用「下载图片」或视频导出');
      const size = Math.max(160, Math.min(720, Math.round(Number(opts.size) || 480)));
      const fps = Math.max(6, Math.min(30, Math.round(Number(opts.fps) || 15)));
      const duration = Math.max(1, Math.min(30, Number(opts.duration) || 16)); // 默认 16 秒一整圈，与参考成片一致
      const count = Math.max(2, Math.round(duration * fps));
      const delay = Math.max(2, Math.round(100 / fps));
      const onP = opts.onProgress || function () {};
      const W = this.W, H = this.H, dpr = this.dpr || 1;
      // 以画面中心取最大正方形，去掉舞台两侧的空白，更适合 X 信息流
      const side = Math.min(W, H);
      const sx = Math.max(0, Math.min(W - side, this.cx - side / 2));
      const sy = Math.max(0, Math.min(H - side, this.cy - side / 2));
      const q0 = this.orientation.slice(), zoom = this.zoom, prevRingSpin = this.ringSpin;
      const base = this._initial(this.view.length);
      const prevHot = this.hot, prevSel = this.selected, prevIntro = this.intro;
      const prevClean = this._exportClean;
      const c = document.createElement('canvas');
      c.width = c.height = size;
      const g = c.getContext('2d', { willReadFrequently: true });
      const frames = [];
      // 零延迟让出主线程：比 setTimeout(0)（浏览器最小 4ms 钳制）快得多，同时保持进度可刷新
      let yieldResolve = null;
      const ych = new MessageChannel();
      ych.port1.onmessage = () => { const fn = yieldResolve; yieldResolve = null; if (fn) fn(); };
      const yieldTask = () => new Promise(res => { yieldResolve = res; ych.port2.postMessage(0); });
      this._recording = true;
      this._exportClean = false;
      this.hot = null; this.selected = null; this.intro = 1;
      this.velocity = [0, 0]; this.focus = null;
      try {
        for (let i = 0; i < count; i++) {
          if (this.destroyed) throw new Error('DESTROYED');
          const t = i / count;
          const yaw = TAU * t;
          if (this.opts.layoutMode === 'rings') this.ringSpin = prevRingSpin + TAU * t;
          else this.orientation = i === 0 ? base : qMul(this._pathRotation(yaw, this.view.length), base);
          this.zoom = zoom;
          this._render();
          g.save();
          g.setTransform(1, 0, 0, 1, 0, 0);
          this._paintExportFrame(g, size); // 米黄背景 + 头像球 + 名字/分数/名次（遵循界面开关）
          g.restore();
          let px;
          try { px = g.getImageData(0, 0, size, size).data; }
          catch (e) { const te = new Error('TAINTED_CANVAS'); te.code = 'TAINTED'; throw te; }
          frames.push(new Uint8Array(px.buffer, px.byteOffset, px.byteLength));
          onP(((i + 1) / count) * 0.45);
          if (i % 8 === 7) await yieldTask();
        }
      } finally {
        this.orientation = q0;
        this.zoom = zoom;
        this.ringSpin = prevRingSpin;
        this.hot = prevHot; this.selected = prevSel; this.intro = prevIntro;
        this._recording = false;
        this._exportClean = prevClean;
        this.dirty = true;
        try { ych.port1.close(); ych.port2.close(); } catch (e) { /* 忽略 */ }
      }
      const result = this._gifEncode(frames, size, size, delay, function (p) { onP(0.45 + p * 0.55); });
      return {
        blob: new Blob([result.bytes], { type: 'image/gif' }),
        width: size, height: size, frames: count,
        fps: Math.round(1000 / delay) / 10, duration: count * delay / 100,
        bytes: result.bytes.length, colors: result.colors
      };
    }

    /* 真正的 GIF89a 编码器：中位切分调色板 + 5bit LUT 映射 + LZW + 帧间透明差分 */
    /* GIF89a 编码器（高性能版）：中位切分调色板 + 5bit LUT + 整型哈希 LZW + 帧间变化包围盒。
       只重编码与上一帧不同的矩形区域（disposal=1），体积更小、速度更快，兼容所有标准解码器。 */
    _gifEncode(frames, w, h, delay, onProgress) {
      const n = frames.length, npix = w * h;
      /* 1) 调色板采样 */
      const SPF = 320;
      const samples = new Array(n * SPF);
      let si = 0;
      for (let f = 0; f < n; f++) {
        const d = frames[f];
        for (let k = 0; k < SPF; k++) {
          const idx = Math.floor((k + 0.5) * npix / SPF) * 4;
          samples[si++] = (d[idx] << 16) | (d[idx + 1] << 8) | d[idx + 2];
        }
      }
      /* 2) 中位切分到 255 色 */
      const boxInfo = list => {
        let r0 = 255, r1 = 0, g0 = 255, g1 = 0, b0 = 255, b1 = 0;
        for (let i = 0; i < list.length; i++) {
          const v = list[i], r = (v >> 16) & 255, gg = (v >> 8) & 255, b = v & 255;
          if (r < r0) r0 = r; if (r > r1) r1 = r;
          if (gg < g0) g0 = gg; if (gg > g1) g1 = gg;
          if (b < b0) b0 = b; if (b > b1) b1 = b;
        }
        const dr = r1 - r0, dg = g1 - g0, db = b1 - b0;
        return { dr: dr, dg: dg, db: db, span: Math.max(dr, dg, db), score: Math.max(dr, dg, db) * Math.sqrt(list.length + 1) };
      };
      let boxes = [samples];
      while (boxes.length < 255) {
        let bi = -1, best = null;
        for (let i = 0; i < boxes.length; i++) {
          if (boxes[i].length < 2) continue;
          const inf = boxInfo(boxes[i]);
          if (inf.span < 1) continue;
          if (!best || inf.score > best.score) { best = inf; bi = i; }
        }
        if (bi < 0) break;
        const list = boxes[bi];
        const ch = best.dr >= best.dg && best.dr >= best.db ? 16 : (best.dg >= best.db ? 8 : 0);
        const hist = new Uint32Array(256);
        for (let i = 0; i < list.length; i++) hist[(list[i] >> ch) & 255]++;
        const half = list.length >> 1;
        let acc = 0, split = 0;
        for (let v = 0; v < 256; v++) { acc += hist[v]; if (acc >= half) { split = v; break; } }
        const left = [], right = [];
        for (let i = 0; i < list.length; i++) { if (((list[i] >> ch) & 255) <= split) left.push(list[i]); else right.push(list[i]); }
        if (!left.length || !right.length) break;
        boxes[bi] = left; boxes.push(right);
      }
      const pcount = boxes.length;
      const palette = new Uint8Array(256 * 3);
      for (let i = 0; i < pcount; i++) {
        const list = boxes[i];
        let r = 0, gg = 0, b = 0;
        for (let k = 0; k < list.length; k++) { const v = list[k]; r += (v >> 16) & 255; gg += (v >> 8) & 255; b += v & 255; }
        const m = list.length || 1;
        palette[i * 3] = Math.round(r / m); palette[i * 3 + 1] = Math.round(gg / m); palette[i * 3 + 2] = Math.round(b / m);
      }
      /* 3) 5-5-5 LUT */
      const lut = new Uint8Array(32768);
      for (let r = 0; r < 32; r++) {
        const rr = (r << 3) | 4;
        for (let gg = 0; gg < 32; gg++) {
          const gv = (gg << 3) | 4;
          for (let b = 0; b < 32; b++) {
            const bv = (b << 3) | 4;
            let best = 0, bd = 1e9;
            for (let i = 0; i < pcount; i++) {
              const dr = rr - palette[i * 3], dg = gv - palette[i * 3 + 1], db = bv - palette[i * 3 + 2];
              const dd = dr * dr * 3 + dg * dg * 4 + db * db * 2;
              if (dd < bd) { bd = dd; best = i; }
            }
            lut[(r << 10) | (gg << 5) | b] = best;
          }
        }
      }
      if (onProgress) onProgress(0.12);
      /* 4) 字节流 */
      let cap = 1 << 20, buf = new Uint8Array(cap), len = 0;
      const need = extra => {
        if (len + extra <= cap) return;
        let nc = cap; while (nc < len + extra) nc *= 2;
        const nb = new Uint8Array(nc); nb.set(buf.subarray(0, len)); buf = nb; cap = nc;
      };
      const byte = b => { if (len >= cap) need(1); buf[len++] = b & 255; };
      const u16 = v => { byte(v & 255); byte((v >> 8) & 255); };
      const str = s2 => { for (let i = 0; i < s2.length; i++) byte(s2.charCodeAt(i)); };
      str('GIF89a');
      u16(w); u16(h); byte(0xF7); byte(0); byte(0);
      need(768); buf.set(palette, len); len += 768;
      byte(0x21); byte(0xFF); byte(0x0B); str('NETSCAPE2.0'); byte(3); byte(1); u16(0); byte(0);

      const HSIZE = 5003;
      const hKeys = new Int32Array(HSIZE);
      const hVals = new Int32Array(HSIZE);
      const sub = new Uint8Array(255);
      const lzw = indices => {
        hKeys.fill(-1);
        let codeSize = 9, nextCode = 258;
        let cur = 0, curBits = 0, subLen = 0, clearFlag = false;
        const flushSub = () => { if (subLen) { byte(subLen); need(subLen); buf.set(sub.subarray(0, subLen), len); len += subLen; subLen = 0; } };
        const putByte = b => { sub[subLen++] = b; if (subLen === 255) flushSub(); };
        const emit = code => {
          cur |= code << curBits; curBits += codeSize;
          while (curBits >= 8) { putByte(cur & 255); cur >>= 8; curBits -= 8; }
          if (nextCode > (1 << codeSize) - 1 || clearFlag) {
            if (clearFlag) { codeSize = 9; clearFlag = false; }
            else if (codeSize < 12) codeSize++;
          }
        };
        emit(256);
        let prefix = indices[0];
        for (let i = 1; i < indices.length; i++) {
          const m = indices[i];
          const v = (m << 12) + prefix;
          let M = (m << 4) ^ prefix;
          if (hKeys[M] === v) { prefix = hVals[M]; continue; }
          const step = M === 0 ? 1 : HSIZE - M;
          let found = false;
          while (hKeys[M] >= 0) {
            M -= step; if (M < 0) M += HSIZE;
            if (hKeys[M] === v) { found = true; break; }
          }
          if (found) { prefix = hVals[M]; continue; }
          emit(prefix);
          prefix = m;
          if (nextCode < 4096) {
            hVals[M] = nextCode++;
            hKeys[M] = v;
          } else {
            hKeys.fill(-1);
            nextCode = 258;
            clearFlag = true;
            emit(256);
          }
        }
        emit(prefix);
        emit(257);
        if (curBits > 0) putByte(cur & 255);
        flushSub();
        byte(0);
      };

      /* 5) 逐帧：只写入变化像素的包围盒（GIF disposal=1 保留上一帧） */
      let prev32 = null;
      for (let f = 0; f < n; f++) {
        const d = frames[f];
        let cur32;
        if (d.byteOffset % 4 === 0) cur32 = new Uint32Array(d.buffer, d.byteOffset, npix);
        else { const tmp = new Uint8Array(npix * 4); tmp.set(d); cur32 = new Uint32Array(tmp.buffer); }
        let x0 = 0, y0 = 0, bw = w, bh = h;
        if (prev32) {
          x0 = w; y0 = h; let x1 = -1, y1 = -1;
          for (let y = 0; y < h; y++) {
            const row = y * w;
            let first = -1, last = -1;
            for (let x = 0; x < w; x++) {
              if (cur32[row + x] !== prev32[row + x]) { if (first < 0) first = x; last = x; }
            }
            if (first >= 0) {
              if (first < x0) x0 = first;
              if (last > x1) x1 = last;
              if (y < y0) y0 = y;
              if (y > y1) y1 = y;
            }
          }
          if (x1 < 0) { x0 = 0; y0 = 0; bw = 1; bh = 1; }
          else { bw = x1 - x0 + 1; bh = y1 - y0 + 1; }
        }
        const idx = new Uint8Array(bw * bh);
        let q = 0;
        for (let y = 0; y < bh; y++) {
          const base = (y0 + y) * w + x0;
          for (let x = 0; x < bw; x++) {
            const v = cur32[base + x];
            const r = v & 255, gg = (v >> 8) & 255, b = (v >> 16) & 255;
            idx[q++] = lut[((r & 0xF8) << 7) | ((gg & 0xF8) << 2) | (b >> 3)];
          }
        }
        byte(0x21); byte(0xF9); byte(0x04);
        byte(1 << 2); // disposal=1：保留上一帧；不透明
        u16(delay); byte(0); byte(0);
        byte(0x2C); u16(x0); u16(y0); u16(bw); u16(bh); byte(0);
        byte(8);
        lzw(idx);
        prev32 = cur32;
        frames[f] = null;
        if (onProgress) onProgress(0.12 + ((f + 1) / n) * 0.88);
      }
      byte(0x3B);
      return { bytes: buf.subarray(0, len), colors: pcount };
    }

    destroy() {
      this.destroyed = true;
      try { if (this._gl) { const lc = this._gl.getExtension('WEBGL_lose_context'); if (lc) lc.loseContext(); } } catch (e) { /* 忽略 */ }
      this._gl = null; this._glFail = true;
      cancelAnimationFrame(this._raf);
      if (this._resizeObserver) this._resizeObserver.disconnect();
      window.removeEventListener('resize', this._onResize);
      document.removeEventListener('visibilitychange', this._onVis);
      this.host.innerHTML = '';
      this.host.classList.remove('as-root');
    }

    /* ── 载入头像后建精灵 ── */
    async _sprites() {
      const run = (this._spriteRun = (this._spriteRun || 0) + 1);
      const theme = this.theme;
      // 只加载当前视图（前 N 人）需要的头像：173 人时默认 24 人只需 24 个头像请求，
      // 切到 50/全部 时 setItems 会再次进入这里，按需加载新增的那部分（已加载的走缓存）。
      const queue = this.view.slice();
      this._atlasDirty = true;
      const CONCURRENCY = 20;
      if (!this._imgCache) this._imgCache = new Map();
      const cache = this._imgCache;
      const proxied = () => null; // 第三方图片代理无 CORS 头且会拖慢加载，统一直连 pbs（其本身带 ACAO:*）
      const attempt = (url, cors, ms) => new Promise(done => {
        const im = new Image();
        if (cors) im.crossOrigin = 'anonymous';
        let settled = false;
        const fin = ok => { if (!settled) { settled = true; done(ok ? im : null); } };
        im.onload = () => fin(true);
        im.onerror = () => fin(false);
        setTimeout(() => fin(false), ms || 9000);
        im.src = url;
      });
      const load = src => new Promise(resolve => {
        if (!src) return resolve(null);
        if (cache.has(src)) return resolve(cache.get(src));
        const px = proxied(src);
        const tries = [];
        if (px && px !== src) tries.push([px, true, 8000]);
        tries.push([src, true, 9000]);
        tries.push([src, false, 12000]);
        (function next(i) {
          if (i >= tries.length) return resolve(null);
          const t = tries[i];
          attempt(t[0], t[1], t[2]).then(im => {
            if (im) { if (!t[1]) this.tainted = true; cache.set(src, im); resolve(im); }
            else next(i + 1);
          });
        })(0);
      });

      // 中心“你”：先用剪影占位，再并行加载真实头像，不排在所有人之后
      const owner = this.opts.owner;
      if (owner && (owner.avatar || owner.handle)) {
        this.ownerSprite = avatarTile(null, { name: owner.name || owner.handle || '你', handle: owner.handle || '' }, theme);
        const osrc = owner.avatar || ('https://unavatar.io/x/' + encodeURIComponent(owner.handle || ''));
        load(osrc).then(oimg => {
          if (this._spriteRun !== run) return;
          this.ownerSprite = avatarTile(oimg, { name: owner.name || owner.handle || '你', handle: owner.handle || '' }, theme);
          this.dirty = true;
        });
      } else {
        this.ownerSprite = null;
      }

      // 先给当前视图的每个位置铺占位剪影：真实头像还在下载时，球面上的分布已经是完整均匀的；真图到了再逐个替换
      let placeholders = 0;
      for (const p of queue) {
        if (!p.sprite) { p.sprite = avatarTile(null, p, theme); placeholders++; }
      }
      if (placeholders) this.dirty = true;

      const total = Math.max(1, queue.length);
      let done = 0;
      const emit = () => {
        if (this._spriteRun !== run) return;
        this.host.dispatchEvent(new CustomEvent('sphere:progress', {
          detail: { phase: 'sprites', done, total: queue.length, percent: done / total, run }
        }));
      };
      emit();
      let cursor = 0;
      const worker = async () => {
        while (cursor < queue.length) {
          if (this._spriteRun !== run) return;
          const p = queue[cursor++];
          const img = p.image || (p.avatar ? await load(p.avatar) : null);
          if (this._spriteRun !== run) return;
          p.image = img || null;
          if (p.sprite && p.sprite[0]) this._glDropSprite(p.sprite[0]);
          p.sprite = avatarTile(img, p, theme);
          this._atlasDirty = true;
          done++;
          this.dirty = true;
          emit();
        }
      };
      await Promise.all(Array.from({ length: CONCURRENCY }, worker));
      if (this._spriteRun !== run) return;
      queue.forEach(p => { if (!p.sprite) { p.sprite = avatarTile(null, p, theme); } });
      this._atlasDirty = true;
      done = total;
      emit();
      if (this._spriteRun !== run) return;
      this.host.classList.add('is-ready');
      const readyDetail = Object.assign({}, this.stats(), { total: queue.length });
      this.host.dispatchEvent(new CustomEvent('sphere:ready', { detail: readyDetail }));
      if (this.opts.onReady) this.opts.onReady(readyDetail);
      this.dirty = true;
    }
  }

  /* 覆盖 setItems：先建精灵再渲染 */
  const baseSetItems = AvatarSphere.prototype.setItems;
  AvatarSphere.prototype.setItems = function (raw) {
    baseSetItems.call(this, raw);
    this._sprites();
    return this;
  };

  AvatarSphere.version = '1.0.0';
  AvatarSphere.autoMount = function (selector) {
    const nodes = [...document.querySelectorAll(selector || '[data-avatar-sphere]')];
    return nodes.map(node => {
      if (node.__sphere) return node.__sphere;   // 已手动实例化，不重复挂
      const opts = {};
      if (node.dataset.src) opts.url = node.dataset.src;
      if (node.dataset.theme) opts.theme = node.dataset.theme;
      if (node.dataset.sizeMode) opts.sizeMode = node.dataset.sizeMode;
      if (node.dataset.ringMode) opts.ringMode = node.dataset.ringMode;
      if (node.dataset.json) { try { opts.items = JSON.parse(node.dataset.json); } catch (e) { /* ignore */ } }
      const inst = new AvatarSphere(node, opts);
      node.__sphere = inst;
      return inst;
    });
  };
  if (typeof document !== 'undefined') {
    if (document.readyState === 'loading') {
      document.addEventListener('DOMContentLoaded', () => AvatarSphere.autoMount());
    } else {
      AvatarSphere.autoMount();
    }
  }
  return AvatarSphere;
});
