# 互动星球 · Orbit

输入一个 X handle，页面通过 fxtwitter 公开接口读取公开帖子与回复，只把实际发生过公开互动的人放进头像球；单纯互关、粉丝或关注关系不计入。

**线上：https://siweimidu.github.io/avatar-sphere/**

## 数据来源

全部来自 fxtwitter 公开接口（无需 key）：

| 请求 | 用途 |
|---|---|
| `GET https://api.fxtwitter.com/2/profile/{handle}` | 账号头像、名称等资料 |
| `GET https://api.fxtwitter.com/2/profile/{handle}/statuses?count=100&with_replies=1&groupthreads=1` | 公开帖子与回复；按游标最多读取 3 页 |

只纳入回复、引用和文本提及里确实出现的对象，不会把纯粉丝、纯关注或互关关系直接算作互动。分为**双向互动**、**我发出的**、**对方发来的**。

评分参照 xcircle.me 的公开算法：回复 3、引用 2、提及 1.5、转发 1；每 30 天减半；同一人同方向同 UTC 日的事件按 `n^0.7` 降权；最终分数为 `(A+B) × (1 + min(A,B)/max(A,B))`（单向互动时平衡项为 0）。球上头像大小按互动分排列。

- 结果按 handle 缓存在 `localStorage` 10 分钟，避免重复请求触发限流。
- fxtwitter 限流（429）或上游接口错误时会有限重试；时间线后续页失败时保留已成功读取页面，并提示结果可能不完整。profile 挂了不会回退到粉丝名单。
- 头像走 `pbs.twimg.com`（支持 CORS），画布不被污染，可直接导出 PNG 和视频。

## 界面

整页只有：handle 输入框（含 `@` 前缀与「生成」）、账号资料条、带球的卡片、底栏控件。

- 资料条显示互动人数和互动总分
- **倍速**：滑块 0–3×，映射到自动滚转角速度 `0.1 × 倍速` rad/s，默认 1×
- **暂停 / 继续**：停止或恢复自动滚转（空格键同样生效）
- **− / +**：缩放（0.62×–3.6×）
- **复位**：姿态与缩放回到初始
- **下载图片**：把当前球体导出为 2 倍分辨率 PNG（文件名 `{handle}-orbit.png`）
- **下载视频**：按当前缩放与朝向开始，完整滚动一圈后回到起始朝向；优先用 WebCodecs 编码 VP8 WebM，支持 MediaRecorder 的浏览器会自动回退
- **图例**：双向互动 / 我发出的 / 对方发来的，点击可按方向筛选
- **人数**：8 / 24 / 50 / 全部，按互动分从高到低展示
- 球体交互：拖动带惯性、滚轮/双指缩放、悬停提示、点击头像弹详情卡
- URL 参数 `?u=handle` 可直达某个账号，默认载入 `LogicalMatrix`

## 文件

```
sphere-globe/
├── app.html                 极简页面（开发态）
├── orbit-standalone.html    单文件成品（CSS/JS/字体全内联）
├── avatar-sphere.js         头像球组件（Canvas 2D 伪 3D，零依赖）
├── avatar-sphere.css        Claude 亮色主题 + 组件样式
├── server.mjs               零依赖本地静态服务器
├── assets/fonts.css + fonts/ Newsreader / Poppins / Lora（latin 子集自托管）
└── tools/
    ├── build-single.mjs     打包 orbit-standalone.html
    ├── test-app.mjs         假数据替身：验收打分、分组、人数、控件与 PNG/视频导出
    ├── probe.mjs            headless Chrome 截图 + console/异常抓取
    └── bench.mjs            球体容量实测
```

## 本地运行

```bash
node server.mjs                 # http://127.0.0.1:8123
node tools/build-single.mjs     # 改完 app.html / 组件后重新打包单文件
node tools/test-app.mjs         # 交互验收（替身数据，不消耗 fxtwitter 配额）
```

## 球体原理（简版）

- 斐波那契球面螺旋布点，按面积均匀；
- 四元数控制姿态，双轴滚转（偏航匀速 + 俯仰 `0.55·sin 2t`）；
- 正交投影，`z` 只用于排序、压暗和压缩量；
- 每个头像用 2×2 切平面仿射矩阵压成椭圆：`dx = 1 − (1−s)·x²/(1−z²)`、`dy = 1 − (s 同式)·y²/(1−z²)`、`sh = (1−s)·xy/(1−z²)`；
- 画完后叠一层球面径向光照，产生体积感；
- 惯性 `v *= exp(−4.6·dt)`（与帧率无关），悬停放大走欠阻尼弹簧，点击定位走 620 ms `easeOutBack`。

算法思路源自 [labixinyi/x-interaction-sphere](https://github.com/labixinyi/x-interaction-sphere)（MIT）。本实现 MIT。
