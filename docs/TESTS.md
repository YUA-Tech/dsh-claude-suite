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
- 旧版复测环境为 Windows x64、Node.js 24.22.3。连续启动 5 个独立进程，常规场景每组 p95 为 18.68、21.36、19.23、18.62、22.95 ms，突发场景为 16.29、18.20、16.31、17.15、16.82 ms。每轮处理 5,700 个字素，丢弃数为 0。这里衡量的是合成场景耗时，不能直接当作渲染帧延迟。跨机器比较前应在相同负载下重跑基线。
- `test/core/thinking-motion.test.mjs` 固定思考角点指示器的写入上限：4 秒动画不超过 900 次属性写入（优化前 1455 次，现为 697 次），2 级压力下写入低于正常的一半。修改指示器后先跑这组测试，再跑 bench。
- `node --expose-gc tools/bench/soak-stream.mjs --rounds 40 --appends 400` 检查重复创建与释放后的范围、注册名和堆采样。
- node tools/bench/check-capsule.mjs

合成计时与浏览器测试只覆盖相应场景。宿主验收需在目标 DSH 中检查主题切换、缩减动效、长会话滚动、切换工作区和插件卸载。删除操作应在可丢弃的测试会话上验证。

## 兼容矩阵

以 package.json 的 engines.dsh 为唯一版本列表，仅接受明确版本号。修改后同步锁文件、README 并重新打包。发布测试核对双语说明、下载地址、截图和版本声明，CI 从声明动态生成存储任务，验证实际安装的存储组件与目标版本一致。Node 20 执行 `npm run gate:compat`，Node 22、24 分别执行完整 gate。各任务只运行一次全套测试。JSONL 测试在 Node 24 运行，以临时目录验证 Zstd 与未压缩写入、占用、空闲释放、删除和重复删除。测试使用真实 Cordis 与存储组件，模拟控制器所有权，不代表完整桌面端认证。

JSONL 冒烟测试另行打开真实的独占写句柄，验证占用时拒绝删除，关闭后允许重试。SQLite 冒烟测试在 `0.3.0-rc.2` 及 `0.4.0-rc.2` 的临时数据库中创建会话，检查能力返回、直接请求被拒绝、前后快照一致及读句柄可用。两个脚本均使用 npm 打包产物。复现步骤见 `.github/workflows/test.yml` 的 storage 任务。

## DSH 0.4.0 RC2 侧栏验收

在隔离配置中安装本次构建的 `.tgz`，确认组合包仅加载一次，内置侧栏已停用。下列测试在源码根目录运行。

```sh
node --test test/core/sidebar-rc2.test.mjs test/core/sidebar-render.test.mjs test/core/view-options-position.test.mjs
```

- 用嵌套目录和共用目录的工作区核对分组、归档计数和折叠状态。连续切换排序与密度，按 Esc 检查焦点，刷新后核对偏好。恢复默认后核对置顶和手动顺序。
- 在明暗主题、窄屏和矮窗口中检查菜单能否完整滚动到批量选择。打开原生工作区编辑器，检查附加目录入口。
- 检查本地搜索、正文结果分页、取消过期请求和索引未完成提示。正文搜索依赖宿主提供 `sessions.searchStream` 和索引。

Web 验收覆盖浏览器中的插件交互。桌面安装器、系统窗口事件和真实模型生成需要分别验证。

## 旧版 DSH Web 流式回放

使用满足目标 DSH 要求的 Node.js。以下示例适用于 Linux 与 Node 24.24.0。先在源码目录运行 npm ci 和 npm run build。CHROMIUM 指向可执行文件。DSH 仅装在独立测试目录，不随插件分发。

```sh
npm install --prefix ../dsh-fixture --no-fund --no-audit --ignore-scripts --save-exact @deepseek-ai/dsh@0.3.0-rc.5
export CHROMIUM=/path/to/chromium
node tools/bench/bench-dsh-web.mjs ../dsh-fixture/node_modules/@deepseek-ai/dsh/lib/bin.js
DSH_WEB_STRESS=1 node tools/bench/bench-dsh-web.mjs ../dsh-fixture/node_modules/@deepseek-ai/dsh/lib/bin.js
HISTORY_AUTO=1 HISTORY_GROUPS=1 npm run bench:history
```

脚本使用临时 DSH_HOME、临时工作区、回环地址的 SSE 模型和独立浏览器，退出时删除测试目录。第二个参数可指定已安装插件目录。第一轮验证 184 个正文包、84 个带组合表情的编号片段、60 行代码、结尾、加载顺序、原生滚轮、输入框及资源回收。第二轮模型发出 10 个文本包后保持连接，点击停止生成，核对本地响应中止与资源释放，并从侧栏新建会话。对照 1.0.6 时只运行第一轮，记录旧版差异。压力模式追加大量 Markdown，默认 CPU 降速系数为 3。设置 DSH_WEB_RATE=1 可单独验证长文本。采样同时检查模拟失焦后的调度帧和页面内持续运行的插件 CSS 动画。perf 输出从提交前到第一轮回复结束后再等 800 毫秒的 Chromium 性能计数差，Duration 单位为秒。p95 覆盖脚本采样开销，不能用于推断桌面帧率、外部模型延迟或所有设备的速度。

## 其他回归检查

- `test/core/feature-registry.test.mjs` 检查延迟加载乱序、重复释放、安装中关闭及契约失败回滚。
- `test/core/stream-pacing.test.mjs` 检查长行续扫、分段围栏、换行和字素边界。
- `test/release/literals.test.mjs` 对照压缩前后的执行结果和 gzip 大小。
- 运行 `node tools/bench/bench-chat-binding.mjs`。默认使用模拟快照，也可追加已安装构建依赖的 DSH `chat-snapshot-builder.ts` 路径。测试在 1,000 轮模拟对话和 3,000 个代码高亮节点中各定位 250 次。原生与回退路径都应返回正确行且不触发面板级全量查询。耗时仅反映定位工作，不能推算桌面端帧率。

## 长对话回归

运行 npm run bench:history，在隔离的无头浏览器内创建 1000 条合成消息。Windows 默认使用 Edge，其他平台默认使用 Chrome，可用 CHROMIUM 指定浏览器路径。HISTORY_RUNS 可设为 1 至 20。测试加载实际离屏模块，模拟调度器、流式信号和滚动压力。检查占位高度、局部编辑、窗口缩放、快速滚动、交互保护、文本选择、新消息追加及卸载。输出 edits.cpu 表示调度回调累计耗时（毫秒），不含浏览器绘制或整个宿主的运行时间。对照旧版时可向脚本传入旧 history.js 文件路径。

`HISTORY_SETUP_MAX_MS` 约束首轮挂载的墙钟时间，`HISTORY_MAX_MS` 约束 edits.cpu。两者都只在设置时生效，不设置时只输出测量结果。CI 使用 3000 毫秒和 20 毫秒，实测本机首轮为 748 至 763 毫秒、调度 CPU 为 0.8 至 1 毫秒。

## 覆盖率与命名上限

`npm run test:coverage` 使用 Node 内置覆盖率。下限为行 52%、分支 70%、函数 68%。当前测试数及覆盖率请查看对应提交的 gate 日志。分支覆盖率会随执行路径稍有波动。新增回调时同时验证正常、取消和清理分支，检查三项与下限的差值。分支或函数余量低于 1 个百分点时优先检查未测路径。

Node 只统计实际载入且路径匹配的源码。首次执行侧栏工厂会暴露原本未被统计的嵌套函数。用量卡挂载测试通过构建后的延迟包运行，不能把它算成 usage.js 的直接源码覆盖。侧栏应同时查看 components.js 和 components/ 下的文件。sidebar-render 覆盖状态、菜单、排序、拖拽和资源释放，sidebar-host 验证宿主调用，client-smoke 复测构建后的展开和折叠布局。theme-ripple 通过按钮触发真实切换逻辑，检查圆心、最远角、动画清理、中断，以及中途指针按压的播放率逆转和中文标签、CSS motionScale 回退。studio-controls 校验动效工作室三档预设仍由 `csp-pills` 与 `capsuleRef()` 组成滑动胶囊；stream-follow 覆盖嵌套可滚动面板的滚轮归属、状态查询、原生揭示和变更记录合并；view-options-position 以模拟 React 渲染校验弹层宽度与左右位置不会越出侧栏，并锁定 section-bar 静止态不再建立 fixed 包含块。

`run-tests.mjs` 以 `--test-concurrency=1` 顺序运行测试文件：release 的编译一致性检查会临时改写共享的 `generated` 产物，并行读取可能偶发看到半写入的结果。

文字动效 2.0（含真实 GSAP SplitText hero 标题）的回归：`hero-title-motion.test.mjs` 检查 SplitText 契约/延迟分层（入口不含 `SplitText.create`）/gsap 3.15.1 pin/闭门 inert；`stream-fade.test.mjs` 的 `clause and sentence marks add a reading beat…` 以及 `cse.test.mjs` 的 `composer ink staggers a multi-grapheme insertion…` 覆盖标点权重、catch-up 压缩、字素逐个 born 与 ZWJ family 跨度；`continuous-experience.test.mjs` 的 `hero placeholder sheen…` 锁住 stream 开关/暂停门、theme token、@supports 与7 秒周期与静态渐变。

`npm run check:naming` 用正则统计 src 下紧跟 const、let、var、function 的一至两个字符的声明，上限为 1550。解构、回调参数和逗号后的其他变量不在统计内。这个数只用于追踪短命名，不能换算成可维护率。运行 `node tools/ci/check-naming.mjs --list` 可定位文件，脚本中 CLEAN_FILES 列出的文件不得新增匹配。
## 渲染回归

`test/release/index-selectors.test.mjs` 核对 CSS 列表、优先级、容错选项和级联顺序。`test/core/stream-paragraphs.test.mjs` 检查段落实测、末段回退、移除和延迟通知。真实宿主回放在结束及中断后检查临时段落标记已清空。

## 桌面调度回归

设置 CHROMIUM 为本机 Chromium 可执行文件。执行以下命令。最后一个命令可省略旧版源码参数，单独验证当前版本。脚本使用 Chromium 和合成页面，不能测量桌面壳的 CPU 或 GPU 占用。

```sh
node --test test/core/cse.test.mjs test/core/desktop-css.test.mjs test/core/view-options-position.test.mjs
node tools/bench/check-process-motion.mjs
node tools/bench/check-hero-motion.mjs
RUNS=3 node tools/bench/bench-desktop.mjs ../baseline/src
```

用 5 毫秒模拟时钟验证窗口事件顺序、空闲降频、输入恢复、ID 为零的帧取消和停用清理。浏览器样例包含 1,000 条历史行、100 帧滚动追加及四次开合。sleepFrames 取模拟失焦后约 2.1 秒的差值，taskSharePct 是最后 2 秒的 CDP TaskDuration 比例。手工测试还需在真实客户端切换焦点、最小化、恢复、上翻、停止生成和卸载。确认窗口失焦后 desktop.armed 为 0，恢复时输入有响应，卸载后诊断对象与插件样式均移除。
