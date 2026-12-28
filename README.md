# 互动星球 · AvatarSphere

零依赖的头像球组件：把一组人（头像 / 名字 / 互动次数）铺在一颗会滚动的球面上，可拖、可缩、可搜、可点。
全部是 **Canvas 2D** 的算术，没有 WebGL、没有 Three.js、没有框架。

**线上地址：https://siweimidu.github.io/avatar-sphere/**（GitHub Pages，单文件版）

| 指标 | 实测值 |
|---|---|
| 依赖 | 0（原生 JS + CSS） |
| 体积 | JS 53 KB / gzip 16 KB；CSS 13 KB / gzip 3.5 KB |
| 容量 | 1500 人：单帧渲染 P50 **2.3 ms**、P95 23.5 ms；800 人：1.4 ms |
| 交互 | 拖动惯性、滚轮/双指缩放、点击定位、搜索、分组过滤、PNG 导出、键盘可操作 |

![互动星球](_shots/final-hero.png)

## 0. 直接打开（两种方式）

- **双击 `orbit-standalone.html`** —— 单文件成品（1.3 MB）：CSS、组件 JS、20 个字体文件、63 人数据全部内联，零外部请求，断网 / `file://` / 发给别人都能完整渲染。改完源码后 `node tools/build-single.mjs` 重新打包。
- **`node server.mjs`** → http://127.0.0.1:8123 —— 多文件开发态，改 CSS/JS 刷新即见。

> 注意：`demo.html` 依赖同目录的 `avatar-sphere.css` / `avatar-sphere.js` / `site.css` / `assets/`，单独拷走一个 HTML 会只剩骨架。要单文件分发就用 `orbit-standalone.html`。

### 换成你的数据（单文件页自带，第 05 节）

打开 `orbit-standalone.html`（或线上地址）滚到「换成你的数据」：

1. 把 JSON / CSV / 文本 **拖进虚线框**或粘贴进文本框（最少只要 `[{"name":"张三","value":120}]`；CSV 认 `name,value,group` 表头，或每行 `名字,数值,分组`，支持双引号转义）；
2. 选尺寸 / 描边 / 转速，点「应用到球体」——筛选项会按你的 `group` 自动重建；
3. 点「下载单文件 HTML」，得到 `my-sphere.html`（内嵌你的数据与所选参数，零外部请求，可直接部署）。

---

## 1. 三十秒挂到你自己的网站

复制这四项到站点目录（纯静态，不需要构建）：

```
sphere-globe/
├── avatar-sphere.js      ← 组件本体
├── avatar-sphere.css     ← 主题与内置 UI
├── data/people.json      ← 你的数据
└── assets/fonts.css + fonts/   ← 可选，自托管字体
```

页面里三行：

```html
<link rel="stylesheet" href="/sphere-globe/avatar-sphere.css">
<div id="ball" style="height:640px"></div>
<script src="/sphere-globe/avatar-sphere.js"></script>
<script>
  new AvatarSphere('#ball', {
    url: '/sphere-globe/data/people.json',
    sizeMode: 'weight',   // 按互动量放大
    ringMode: 'group',    // 按分组描边
    sweep: 0.1            // 自动滚转角速度 rad/s
  });
</script>
```

懒人模式（连 JS 都不用写，脚本会自己扫描）：

```html
<div data-avatar-sphere data-src="/api/people.json" data-theme="light" style="height:560px"></div>
```

实例挂在元素上，随时取用：`document.querySelector('[data-avatar-sphere]').__sphere.filter('mutual')`。

### 三种接入姿势

**A. 纯静态托管**（Vercel / Netlify / GitHub Pages / 阿里云 OSS 均可）
把 `sphere-globe/` 整个丢进静态目录，数据换成你的 `people.json`。

**B. 后端出 JSON**
组件只吃一个数组，什么后端都行：

```js
// Node / Express
app.get('/api/people', async (req, res) => {
  const rows = await db.query(`select id, name, handle, avatar_url as avatar,
                                      interactions as value, kind as "group"
                               from people order by interactions desc limit 300`);
  res.json({ people: rows });           // 字段别名组件会自动适配，不用改后端结构
});
```

```php
<?php
// PHP
header('Content-Type: application/json; charset=utf-8');
echo json_encode(['people' => $pdo->query(
  'SELECT id,name,handle,avatar_url AS avatar,interactions AS value,kind AS `group` FROM people'
)->fetchAll(PDO::FETCH_ASSOC)]);
```

**C. iframe 嵌入**（博客、文档站、Notion 外链页）

```html
<iframe src="/sphere-globe/embed.html?src=/api/people.json&size=weight&chrome=min"
        style="width:100%;height:640px;border:0" loading="lazy"></iframe>
```

`embed.html` 支持的参数：`src`（JSON 地址）· `theme=light|dark` · `size=equal|weight` · `ring=group|value|none` · `chrome=full|min` · `zoom=1.0` · `sweep=0.1`

---

## 2. 它凭什么看起来像一颗球

这是你要的"这种球形会滚动是怎么做的"。整套东西只有六步，全部是标量运算，没有一个矩阵库。

### 2.1 布点：斐波那契螺旋，等面积

球面上均匀撒点，最容易踩的坑是按经纬度均匀取样——两极会挤成一坨。正确做法是**等面积**取样：

```js
for (let i = 0; i < n; i++) {
  const y = 1 - (2 * i + 1) / n;               // 纬度，均匀分配的是面积不是角度
  const h = Math.sqrt(Math.max(0, 1 - y * y));
  const a = i * Math.PI * (3 - Math.sqrt(5));  // 黄金角 ≈ 137.5°
  pts.push([h * Math.sin(a), y, h * Math.cos(a)]);
}
```

`y` 线性递进相当于把球面按面积切成 n 条等宽的纬度带，剩下的交给黄金角散开经度。这样 63 个人和 1500 个人的分布都均匀，不会出现"赤道一堆、头顶一堆"。

### 2.2 姿态：四元数，双轴滚转

球体的朝向由一个单位四元数 `q = (x, y, z, w)` 表示。拖拽时把位移合成一个绕水平轴的旋转，**左乘**当前姿态：

```js
const n = Math.hypot(dx, dy);
orientation = qMul(qAxis(dy / n, dx / n, 0, n), orientation);
```

自动播放时不能只绕 Y 轴转，否则永远只有赤道从眼前经过，两极的头像永远看不见。要两条曲线叠加：

```js
pitch = 0.55 * Math.sin(2 * t);   // 俯仰往复
yaw   = t;                        // 偏航一直走
path  = qMul(qAxis(1,0,0,pitch), qAxis(0,1,0,yaw));
```

每帧真正施加的是**两个路径姿态之间的增量**，而不是路径本身：

```js
const delta = qMul(path(t), qConj(path(t - dt)));
orientation = qMul(delta, orientation);
```

这样用户中途拖过球，自动旋转不会把视角"拽回"路径上，而是从当前姿态继续——手感上就是"球一直在滚，我只是推了它一把"。

### 2.3 投影：正交，不用透视

旋转后的 `(x, y, z)` 直接当屏幕坐标用：

```
屏幕 x = cx + R · x
屏幕 y = cy − R · y
```

没有相机、没有 fov、没有透视除法。`z` 只干三件事：排序（远的先画）、压暗（`alpha = 0.1 + 0.9·z^0.85`）、决定贴片的压缩量。

代价是没有近大远小的立体感，收益是：永远不会因为相机参数把头像推到画布外，尺寸计算全是可预测的常数。1500 人的球之所以稳，就是因为这里没有除法。

### 2.4 贴片：2×2 仿射矩阵做切向压缩（关键一步）

如果每个头像都画成正圆，无论怎么摆都像"贴在平面圆盘上的贴纸"。真正让人读到"球"的，是**边缘的头像被压成了椭圆**。

从球面上取一点 `(x, y, z)`，它旁边有个半径 `s` 的小圆盘，圆盘所在的切平面侧对视线。投影后这个圆盘变成椭圆，其 2×2 变换矩阵是：

```
[ dx  sh ]      dx = 1 − (1 − squash)·x² / (1 − z²)
[ sh  dy ]      dy = 1 − (1 − squash)·y² / (1 − z²)
                sh =     (1 − squash)·xy / (1 − z²)
```

`1 − z² = x² + y²`，所以 `x²/(1−z²) ≤ 1`，`dx、dy ∈ [squash, 1]`，永远不会翻转或炸开。

代码里就是 canvas 的一个 transform：

```js
c.translate(px, py);
c.transform(dx, sh, sh, dy, 0, 0);   // 圆 → 切平面椭圆
c.drawImage(sprite, -s, -s, 2 * s, 2 * s);
```

`squash` 取 `min(z, (1 − √(x²+y²)) / base + 0.05)`：越靠球缘越扁，同时保证大圆盘不会压成一条线。极扁的那几张再加一道渐隐（`edge = (scale−0.08)/0.30`），否则球缘会出现一条白线。

这一条是整件事里唯一"非显然"的公式，也是它一眼不像贴纸的原因。

### 2.5 明暗：排序 + 一层球面光照

按 `z` 升序画（远→近），透明度随 `z` 衰减。但光靠 alpha 是不够的——头像本身是平的。

画完所有头像后，在球体圆内**再叠一层径向渐变**：

```js
// 左上亮、球缘暗，裁剪进球体圆内
grad = radial(cx − 0.34R, cy − 0.44R, 0.08R → cx, cy, 1.04R)
grad += [shadeHi, transparent, shadeLo@5%, shadeLo]
```

这一层是"球体"感的来源。头像提供细节，这层渐变提供体积。再补一条 1px 的内亮描边，球就从背景里"抠"出来了。

### 2.6 手感：指数摩擦 + 欠阻尼弹簧 + 过冲补间

**惯性**必须与帧率无关，否则 120Hz 屏上滑得飞快、30Hz 上立刻停：

```js
rotate(v · dt);
v *= Math.exp(-4.6 * dt);          // 不是 v *= 0.95，那是以帧为单位的
```

**悬停/选中放大**用欠阻尼弹簧，允许一次可见的过冲再收住——"Q 弹"就是这点过冲：

```js
vel += (target − scale) * 130 * dt;
vel *= Math.pow(0.86, dt * 60);    // 阻尼也按帧率归一
scale += vel * dt;
```

**点击定位**用 `easeOutBack`（s = 1.06）在 620 ms 内把目标转到 `z = +1`；它会稍稍转过去一点再回来，视觉上"顿"一下，比线性补间有分量。旋转走的是最小轴角公式：

```js
axis = normalize(cross(v, [0,0,1]));
angle = acos(clamp(dot(v, [0,0,1]), -1, 1));
orientation = qMul(qAxis(...axis, angle * ease), startOrientation);
```

### 2.7 省电：三层缓存

1. **球体本体**（渐变 + 落影 + 边缘）烘进一张 1024² 纹理，缩放时只做一次 `drawImage`，不重画渐变；
2. **头像**建 164 / 92 / 50 / 28 四级 mip，按屏幕像素宽度选级，小头像不必采样大图；
3. 主循环**只在 dirty 时重绘**——不转、不悬停、不拖拽时一帧都不画。

### 2.8 和参考实现的差别

这套数学来自 [labixinyi/x-interaction-sphere](https://github.com/labixinyi/x-interaction-sphere)（把 X 的回复导出包做成单文件 HTML 星球）。它是一次性的产物：数据 base64 内联、生成完就固定。

这一版把它拆成了**运行时组件**，并补上原版没有的部分：

| 能力 | 原参考 | 本实现 |
|---|---|---|
| 数据 | 构建时内联 | 运行时 `fetch` / 数组 / 属性挂载，`setItems` 可热换 |
| 搜索 | 文本高亮定位 | 输入即筛 + 键盘上下选择 + 回车定位 |
| 分组 | 无 | `group` 字段 → 过滤、彩环、统计 |
| 详情 | 无 | 点击弹卡（头像、互动数、分组、外链） |
| 导出 | Python 出 PNG/MP4 | 浏览器内 `exportPNG()`，含污染检测 |
| 主题 | 深色硬编码 | CSS 变量驱动，浅/深双主题 |
| 明暗 | 仅 alpha | 追加球面光照层 + 球缘渐隐 |
| 无障碍 | 无 | 键盘操作、`aria-live`、隐藏的语义列表 |
| 事件 | 无 | `sphere:select` / `:ready` / `:filter` / `:zoom` |

---

## 3. 数据格式

```json
{
  "people": [
    {
      "id": "leewei",
      "name": "李维",
      "handle": "leewei",
      "avatar": "https://cdn.example.com/a.jpg",
      "value": 412,
      "group": "mutual",
      "url": "https://x.com/leewei"
    }
  ]
}
```

顶层可以是数组，也可以是 `{ people / users / items / data: [...] }`。每条记录**不需要改键名**，以下别名都认：

| 内部字段 | 接受的别名 |
|---|---|
| `id` | `id` · `user_id` · `key`（缺省用 handle 或序号） |
| `name` | `name` · `nickname` · `display_name` |
| `handle` | `handle` · `username` · `screen_name` · `login` |
| `avatar` | `avatar` · `avatar_url` · `img` · `image` · `picture` |
| `value` | `value` · `count` · `total` · `weight` · `score` |
| `group` | `group` · `kind` · `category` · `type` |
| `url` | `url` · `link` · `href`（都没有且给了 handle 时自动拼 `https://x.com/<handle>`） |

三个约定：

- **`avatar` 为空** → 按名字生成"淡彩纸片"头像（组色 12% + 纸色底 + 首字/末两字），不依赖任何外部请求。所有头像都失败时页面依然完整。
- **`value` 只影响大小和排序**，不影响是否显示。`sizeMode: 'equal'` 时完全不看它。
- **`group` 决定彩环颜色和过滤项**，没给就是单色。

---

## 4. 参数表

| 参数 | 默认 | 说明 |
|---|---|---|
| `items` / `url` | `null` | 数据数组，或 JSON 地址（自动 `fetch`，失败派发 `sphere:error`） |
| `sizeMode` | `'equal'` | `equal` 等大；`weight` 按 `value` 开方放大，范围 0.80–1.14 倍 |
| `ringMode` | `'group'` | `none` 无环 / `group` 按分组上色 / `value` 只给最高分加主色环 |
| `ringThreshold` | `0` | `ringMode:'value'` 时的阈值，超过即加环 |
| `emphasis` | `true` | 让 `value` 最高的几个优先占正面格位（开局第一眼看到的就是大 V） |
| `autoRotate` | `true` | 自动滚转；`prefers-reduced-motion` 下强制关闭 |
| `sweep` | `0.1` | 自动滚转角速度（rad/s），0.05 很慢、0.3 明显快 |
| `zoom` / `minZoom` / `maxZoom` | `1` / `0.62` / `3.6` | 缩放与夹取范围 |
| `theme` | `'light'` | `light` / `dark`，也可用 CSS 变量覆盖任意色值 |
| `maxItems` | `2500` | 超出截断 |
| `groupColors` | 内置 6 色 | 自定义分组色板（十六进制数组） |
| `groupLabels` | `null` | `{ mutual: '互相关注' }`，详情卡里显示中文而不是原始 key |
| `labels` | 内置中文 | 所有 UI 文案，可整组替换成英文 |
| `chrome` | 全开 | `{ search, dock, detail, hint }` 逐个关闭内置 UI，只留球 |
| `onSelect` / `onHover` / `onReady` / `onFilter` | `null` | 回调；同等信息也会以 CustomEvent 派发到宿主元素 |

## 5. 方法与事件

```js
const s = new AvatarSphere('#ball', { url: '/api/people.json' });

s.setItems(list)     // 整体换数据（重建头像、重新布点）
s.load(url)          // 换接口
s.filter('mutual')   // 只看某组；'all' 复原
s.focusItem('leewei')// 球转过去把这人送到正面 + 弹卡片
s.play(false)        // 停转；play() 不带参就是切换
s.setZoom(1.4)       // 缩放
s.reset()            // 姿态复位
s.clear()            // 收起选中
s.stats()            // { count, total, all, groups }
s.exportPNG()        // 导出当前画面（2 倍图，直接触发下载）
s.destroy()          // 卸载、解绑所有监听
```

| 事件 | `detail` |
|---|---|
| `sphere:ready` | `{ count, total, all, groups }` 头像全部就绪 |
| `sphere:select` | 被选中那条完整数据 |
| `sphere:filter` | `{ key, stats }` |
| `sphere:zoom` | `{ zoom }` |
| `sphere:error` | `Error`（数据加载失败或导出被 CORS 拦） |

键盘：`← → ↑ ↓` 转动 · `空格` 停/转 · `+ -` 缩放 · `/` 搜索 · `Esc` 收起 · 双击空白复位。

## 6. 主题与定制

所有颜色都是 CSS 变量，改这几个就换肤：

```css
.stage .as-root {
  --as-paper: #faf9f5;        /* 画布底色（也用于卡片遮罩） */
  --as-ink: #3d3929;          /* 主文字 / 主要按钮底 */
  --as-accent: #c96442;       /* 强调色：涟漪、选中、链接 */
  --as-ball-hi: #fdfbf4;      /* 球体高光 */
  --as-ball-mid: #ece5d5;
  --as-ball-lo: #d3cab6;      /* 球体暗部 */
  --as-ball-rim: #bfb59f;     /* 球缘描边 */
  --as-shadow: rgba(110,84,48,.26);
  --as-halo: rgba(201,100,66,.34);   /* 轨道环 1 */
  --as-halo-2: rgba(120,140,93,.30); /* 轨道环 2 */
  --as-ring: rgba(255,255,255,.92);  /* 头像外白环 */
  --as-surface: rgba(255,255,255,.82); /* 悬浮控件底 */
}
```

构图也是变量：

```css
--as-cx: 52%;   /* 球心横向位置 */
--as-cy: 47%;   /* 球心纵向位置 */
--as-r: 0.355;  /* 球半径 = 短边 × 0.355 */
```

深色主题：`new AvatarSphere(el, { theme: 'dark' })`，或给宿主加 `data-theme="dark"`。

## 7. 部署

**nginx**（推荐，字体长缓存、JS 短缓存）

```nginx
location /sphere-globe/ {
  alias /var/www/site/sphere-globe/;
  add_header Cache-Control "public, max-age=3600";
}
location ~* /sphere-globe/(assets/fonts/.*\.woff2|avatar-sphere\.(js|css))$ {
  alias /var/www/site/sphere-globe/$1;
  add_header Cache-Control "public, max-age=31536000, immutable";
}
```

**Verification / Vercel / Pages**：目录原样上传即可，`/api/people.json` 换成你的函数路由。

**跨站调用接口**：`fetch` 需要接口返回 `Access-Control-Allow-Origin`；头像图片如果来自别的域，**导出 PNG** 需要对方允许 CORS（见下）。

## 8. 容量与实测

本机 Windows / Chrome headless / DPR 2 / 视口 1200×900，数据为程序化头像：

| 人数 | 建头像 | 单帧 P50 | 单帧 P95 | 可见头像 | 头像直径 |
|---|---|---|---|---|---|
| 64 | 42 ms | 0.1 ms | 0.3 ms | 32 | 136 px |
| 200 | 88 ms | 0.3 ms | 1.1 ms | 99 | 70 px |
| 400 | 165 ms | 0.5 ms | 1.6 ms | 196 | 37 px |
| 800 | 334 ms | 1.4 ms | 3.7 ms | 395 | 36 px |
| 1500 | 638 ms | 2.3 ms | 23.5 ms | 738 | 28 px |

结论：**60~400 人是舒适区**（无论多少人，正面只会显示一半）。超过 800 人建议关掉 `sizeMode`（差异已经看不清）、把 `--as-r` 调到 0.42 让球更大只、并考虑用 `maxItems` 截断。

`buildMs` 是建头像（离屏 canvas + mip）的时间，是一次性的；真实图片走网络，会和它并行。

## 9. 已知边界

- **导出 PNG 与跨域头像**：组件加载图片时先试 `crossOrigin="anonymous"`，失败才退回普通加载。若头像域没开 CORS，图能显示但画布被"污染"，`exportPNG()` 会捕获异常并提示"头像域名未开启 CORS"。要让导出可用，头像域加 `Access-Control-Allow-Origin: *`。
- **人很少时球面会空**：8 个人在球上，正面只有 3~4 个可见——这是球面几何决定的，不是布局 bug。20 人以上才有"球"的观感；人少时把 `--as-r` 调小（如 0.26）让球收紧。
- **`color-mix()`**：用于部分悬浮态背景，Safari 16.2 / Chrome 111 以下会走前面写的纯色兜底，不影响可用性。
- **iOS**：手势走 Pointer Events（iOS 13+）。`touch-action: none` 已设，滚动页面时不会误拖球。

## 10. 目录与自测

```
sphere-globe/
├── avatar-sphere.js          组件（UMD，可 <script> 也可 ESM 副作用导入）
├── avatar-sphere.css         Claude 亮色 / 深色主题 + 内置 UI
├── demo.html                 展示站（原理拆解 + 接入文档）
├── orbit-standalone.html     单文件成品：CSS/JS/字体/数据全内联，双击即开
├── embed.html                iframe 最小挂载页
├── site.css                  展示站样式
├── server.mjs                零依赖静态服务器（含 /api/people.json）
├── data/people.json          63 人样例（无头像，走程序化生成）
├── data/people-photos.json   8 人样例（不同宽高比的 SVG，验证 cover 裁切）
├── assets/fonts.css + fonts/ Newsreader / Poppins / Lora（latin 子集自托管）
└── tools/
    ├── probe.mjs             headless Chrome 截图 + console/异常抓取
    ├── interact.mjs          14 项交互断言（拖拽、惯性、聚焦、搜索、导出、帧率）
    ├── bench.mjs             容量实测
    ├── gen-data.mjs          生成 people.json
    ├── gen-fonts.mjs         从 Google Fonts CSS 生成自托管 @font-face
    ├── gen-samples.mjs       生成不同宽高比的样例头像
    └── build-single.mjs      打包 orbit-standalone.html（内联 CSS/JS/字体/数据）
```

```bash
node server.mjs                       # → http://127.0.0.1:8123
node tools/interact.mjs               # 交互回归，14 项全绿才返回 0
node tools/bench.mjs                  # 容量曲线
node tools/probe.mjs http://127.0.0.1:8123/ _shots/a.png --scroll=980
```

`interact.mjs` 当前结果：**14/14 通过**（实例化、绘制、悬停提示、拖拽、惯性、点击选中、转正、滚轮、搜索聚焦、搜索定位、分组过滤、暂停播放、PNG 导出、帧率）。

## 11. 出处与授权

- 算法思路与切向压缩公式源自 [labixinyi/x-interaction-sphere](https://github.com/labixinyi/x-interaction-sphere)（MIT）。
- 视觉语言来自 Claude Design System 亮色主题（暖纸底 `#faf9f5` / 陶土红 `#c96442` / Newsreader + Poppins + Lora）。
- 动效参数（弹簧、摩擦、过冲、进场曲线）按「网页 Q 弹动效」手感规范取值。
- 本实现 MIT。
