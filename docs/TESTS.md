# 测试方法与验证范围

在源码根目录完成 `npm ci` 与 `npm run build` 后运行。测试数量以当前命令输出为准。

| 命令 | 检查范围 |
| --- | --- |
| `npm test` | 调度、事件分发、资源清理、主题交互、侧栏、分段胶囊与 iOS 26 胶囊开关拖拽/同心 R 角/图标光学线宽（`test/core/capsule.test.mjs`）、图标变形与微交互（`test/core/morph-runtime.test.mjs`）、六态思考角点（`test/core/corner-dots*.test.mjs`）、流式槽位节拍与弹簧跟随滚动（`test/core/stream-pacing.test.mjs`、`test/core/stream-fade.test.mjs`、`test/core/stream-follow.test.mjs`）、柔和边缘与面板样式表激活（`test/core/soft-edges.test.mjs`、`test/core/architecture.test.mjs`）、临时目录中的会话删除（含子代理级联、先预检后关闭、目录清理、服务端截止时间）、批量删除与用量账本保留/一键清除 |
| `npm run test:special` | 字体、图形资产、主题对比度、Unicode 字素语料 |
| `npm run audit` | JS 与 CSS 编译警告、入口文件、模块覆盖、生产测试钩子 |
| `npm run fonts` | 全部字体路由的字节、响应头、SHA-256 和许可证 |
| `npm run pack:artifact` 后运行 `npm run test:release` | 版本、文档链接、文件清单、构建摘要与缓存重建 |
| `npm run check:naming` | 单字母声明总数不超过上限，已清理的文件不得回退 |
| `npm run test:coverage` | 覆盖率下限：行 52%、分支 70%、函数 68% |
| `npm run gate` | 完整构建、验证和打包流程 |

日志代际测试优先创建指向主日志的文件符号链接。Windows 返回 EPERM 时，在同一代际路径创建目录联接，并检查主日志、联接与目标哨兵文件。支持文件符号链接的平台执行原生文件链接分支。

矩阵测试覆盖四组像素比、明暗主题、195 帧运动、静态收尾与清屏，逐条记录矩形、颜色、透明度和绘制顺序。布局测试检查初次挂载、位移合并、移出视口和重新入场。

## 性能与生命周期

- `npm run bench` 输出本机帧任务、文本事件、矩阵绘制和流式扫描的合成测量。流式场景以两轮预热和 23 轮采样计算中位数及第 95 百分位，同时检查文字覆盖量。
- 复测环境为 Windows x64、Node.js 24.22.3。连续启动 5 个独立进程，常规场景每组 p95 为 18.68、21.36、19.23、18.62、22.95 ms，突发场景为 16.29、18.20、16.31、17.15、16.82 ms。每轮处理 5,700 个字素，丢弃数为 0。这里衡量的是合成场景耗时，不能直接当作渲染帧延迟。跨机器比较前应在相同负载下重跑基线。
- `test/core/thinking-motion.test.mjs` 固定思考角点指示器的写入上限：4 秒动画不超过 900 次属性写入（优化前 1455 次，现为 697 次），2 级压力下写入低于正常的一半。修改指示器后先跑这组测试，再跑 bench。
- `node --expose-gc tools/bench/soak-stream.mjs --rounds 40 --appends 400` 检查重复创建与释放后的范围、注册名和堆采样。
- node tools/bench/check-capsule.mjs

合成计时与浏览器测试只覆盖相应场景。宿主验收需在目标 DSH 中检查主题切换、缩减动效、长会话滚动、切换工作区和插件卸载。删除操作应在可丢弃的测试会话上验证。

## 兼容矩阵

以 package.json 的 engines.dsh 为唯一版本列表，仅接受明确版本号。修改后同步锁文件、README 并重新打包。发布测试核对声明，CI 从声明动态生成存储任务，验证实际安装的存储组件与目标版本一致。Node 20 执行 `npm run gate:compat`，Node 22、24 分别执行完整 gate。各任务只运行一次全套测试。JSONL 测试在 Node 24 运行，以临时目录验证 Zstd 与未压缩写入、占用、空闲释放、删除和重复删除。测试使用真实 Cordis 与存储组件，模拟控制器所有权，不代表完整桌面端认证。

JSONL 冒烟测试另行打开真实的独占写句柄，验证占用时拒绝删除，关闭后允许重试。SQLite 冒烟测试在 `0.3.0-rc.2` 及 `0.3.0-rc.5` 的临时数据库中创建会话，检查能力返回、直接请求被拒绝、前后快照一致及读句柄可用。两个脚本均使用 npm 打包产物。复现步骤见 `.github/workflows/test.yml` 的 storage 任务。

## 1.0.6 回归检查

- `test/core/feature-registry.test.mjs` 检查延迟加载乱序、重复释放、安装中关闭及契约失败回滚。
- `test/core/stream-pacing.test.mjs` 检查长行续扫、分段围栏、换行和字素边界。
- `test/release/literals.test.mjs` 对照压缩前后的执行结果和 gzip 大小。
- 运行 `node tools/bench/bench-chat-binding.mjs`。默认使用模拟快照，也可追加已安装构建依赖的 DSH `chat-snapshot-builder.ts` 路径。测试在 1,000 轮模拟对话和 3,000 个代码高亮节点中各定位 250 次。原生与回退路径都应返回正确行且不触发面板级全量查询。耗时仅反映定位工作，不能推算桌面端帧率。

## 长对话回归

运行 npm run bench:history，在隔离的无头浏览器内创建 1000 条合成消息。Windows 默认使用 Edge，其他平台默认使用 Chrome，可用 CHROMIUM 指定浏览器路径。HISTORY_RUNS 可设为 1 至 20。测试加载实际离屏模块，模拟调度器、流式信号和滚动压力。检查占位高度、局部编辑、窗口缩放、快速滚动、交互保护、文本选择、新消息追加及卸载。输出 edits.cpu 表示调度回调累计耗时（毫秒），不含浏览器绘制或整个宿主的运行时间。对照旧版时可向脚本传入旧 history.js 文件路径。

`HISTORY_SETUP_MAX_MS` 约束首轮挂载的墙钟时间，`HISTORY_MAX_MS` 约束 edits.cpu。两者都只在设置时生效，不设置时只输出测量结果。CI 使用 3000 毫秒和 20 毫秒，实测本机首轮为 748 至 763 毫秒、调度 CPU 为 0.8 至 1 毫秒。

## 覆盖率与命名上限

`npm run test:coverage` 使用 Node 内置覆盖率。下限为行 52%、分支 70%、函数 68%。1.0.6 在 Node 24 上的发布基线为 576 项全部通过，行覆盖率 78.44%、分支覆盖率 73.64%、函数覆盖率 76.81%。分支覆盖率会随执行路径稍有波动。新增回调时同时验证正常、取消和清理分支，检查三项与下限的差值。分支或函数余量低于 1 个百分点时优先检查未测路径。

Node 只统计实际载入且路径匹配的源码。首次执行侧栏工厂会暴露原本未被统计的嵌套函数。用量卡挂载测试通过构建后的延迟包运行，不能把它算成 usage.js 的直接源码覆盖。侧栏应同时查看 components.js 和 components/ 下的文件。sidebar-render 覆盖状态、菜单、排序、拖拽和资源释放，sidebar-host 验证宿主调用，client-smoke 复测构建后的展开和折叠布局。theme-ripple 通过按钮触发真实切换逻辑，检查圆心、最远角、动画清理、中断，以及中途指针按压的播放率逆转和中文标签、CSS motionScale 回退。studio-controls 校验动效工作室三档预设仍由 `csp-pills` 与 `capsuleRef()` 组成滑动胶囊；stream-follow 覆盖嵌套可滚动面板的滚轮归属、状态查询、原生揭示和变更记录合并；view-options-position 以模拟 React 渲染校验弹层宽度与左右位置不会越出侧栏，并锁定 section-bar 静止态不再建立 fixed 包含块。

`run-tests.mjs` 以 `--test-concurrency=1` 顺序运行测试文件：release 的编译一致性检查会临时改写共享的 `generated` 产物，并行读取可能偶发看到半写入的结果。

文字动效 2.0（含真实 GSAP SplitText hero 标题）的回归：`hero-title-motion.test.mjs` 检查 SplitText 契约/延迟分层（入口不含 `SplitText.create`）/gsap 3.15.1 pin/闭门 inert；`stream-fade.test.mjs` 的 `clause and sentence marks add a reading beat…` 以及 `cse.test.mjs` 的 `composer ink staggers a multi-grapheme insertion…` 覆盖标点权重、catch-up 压缩、字素逐个 born 与 ZWJ family 跨度；`continuous-experience.test.mjs` 的 `hero placeholder sheen…` 锁住 stream 开关/暂停门、theme token、@supports 与单次 7s 节律。

`npm run check:naming` 用正则统计 src 下紧跟 const、let、var、function 的一至两个字符的声明，上限为 1641。解构、回调参数和逗号后的其他变量不在统计内。这个数只用于追踪短命名，不能换算成可维护率。运行 `node tools/ci/check-naming.mjs --list` 可定位文件，脚本中 CLEAN_FILES 列出的文件不得新增匹配。