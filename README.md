# 互动星球 · Orbit

输入一个 X handle（或粘贴主页链接），页面通过 fxtwitter 公开接口读取公开帖子与回复，只把实际发生过公开互动的人放进头像球 / 圆环；单纯互关、粉丝或关注关系不计入。

**线上：https://siweimidu.github.io/avatar-sphere/**

## 数据来源

全部来自 fxtwitter 公开接口（无需 key）：

| 请求 | 用途 |
|---|---|
| `GET https://api.fxtwitter.com/2/profile/{handle}` | 账号头像、名称等资料 |
| `GET https://api.fxtwitter.com/2/profile/{handle}/statuses?count=100&with_replies=1&groupthreads=1` | 公开帖子与回复；按游标最多读取 3 页 |

只纳入回复、引用和文本提及里确实出现的对象，不会把纯粉丝、纯关注或互关关系直接算作互动。分为**双向互动**、**我发出的**、**对方发来的**。

评分参照 xcircle.me 的公开算法：回复 3、引用 2、提及 1.5、转发 1；每 30 天减半；同一人同方向同 UTC 日的事件按 `n^0.7` 降权；最终分数为 `(A+B) × (1 + min(A,B)/max(A,B))`（单向互动时平衡项为 0）。头像大小与圈层位置按互动分排列。

- **真实头像**：优先用时间线返回的 `avatar_url`；时间线里只有用户名、没有头像字段的人（例如“我回复了对方”但对方没出现在我的时间线里）自动用 `https://unavatar.io/x/{handle}` 补齐，不再退回首字母。
- 结果按 handle 缓存在 `localStorage` 10 分钟；请求超过 10 分钟仍保留，作为上游故障时的兜底展示。
- 每次请求 8 秒超时；资料 1 次重试、时间线 2 次重试；失败时在状态栏给出原因和「重试」按钮，不会回退到粉丝名单。
- 头像域名支持 CORS，画布不被污染，可直接导出 PNG 和视频。

## 界面

- **handle 输入框**：支持 `@name`、`name`、`x.com/name`、`twitter.com/name` 与带参数的链接；回车或点「生成」。
- **资料条**：账号头像、名称、@handle，以及互动人数、互动总分。
- **视图**：
  - **星球**（默认）：可拖拽、会滚动的 3D 头像球，支持倍速、暂停、缩放、复位。
  - **圆环**：参考 xcircle 的同心圆环——你居中，分数越高越靠内；8 人一圈、24 人两圈（8+16）、50 人三圈（9+16+25），外圈头像更小。
- **配色**：奶油、墨夜、深林、暖阳、海盐、玫瑰六套，页面与画布同步换色。
- **显示**：名字、分数、名次三个开关；开启名次时前三名有金色描边与金色名次徽章。
- **人数**：8 / 24 / 50 / 全部，按互动分从高到低取前 N 人。
- **互动名单**：卡片下方列出所有互动对象、名次、方向标签、互动分与发出/收到分；取消勾选某人即移出，候补会依次补上；重新勾选恢复。
- **下载图片**：把当前视图导出为 2 倍分辨率 PNG。
- **下载视频**：按当前缩放与朝向完整转一圈（星球滚一圈 / 圆环转一圈），首尾一致可循环；优先 WebCodecs 编码 VP8 WebM，不支持时自动回退 MediaRecorder。
- **复制分享链接**：把当前账号、人数、视图、配色、显示开关与排除名单写进 URL，打开即还原同一配置。

## 文件

```
sphere-globe/
├── app.html                 页面（开发态）
├── orbit-standalone.html    单文件成品（CSS/JS/字体全内联）
├── avatar-sphere.js         头像球 / 圆环组件（Canvas 2D，零依赖）
├── avatar-sphere.css        组件基础样式
├── server.mjs               零依赖本地静态服务器
├── assets/fonts.css + fonts/ Newsreader / Poppins / Lora（latin 子集自托管）
└── tools/
    ├── build-single.mjs     打包 orbit-standalone.html
    ├── test-app.mjs         假数据替身：打分、分组、主题、圆环、标注、补位、分享、PNG/视频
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
- 每个头像用 2×2 切平面仿射矩阵压成椭圆；
- 画完后叠一层球面径向光照，产生体积感；
- 圆环视图按名次把头像分配到同心环，中心为账号本人并带「你」角标。

算法思路源自 [labixinyi/x-interaction-sphere](https://github.com/labixinyi/x-interaction-sphere)（MIT），互动口径与展示参考 xcircle.me。本实现 MIT。
