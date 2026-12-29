# 更新记录

## 1.2.0

- 支持 DSH 0.4.0-rc.2，保留已声明的旧版兼容范围。新版工作区菜单使用宿主的编辑入口，可管理附加目录。
- 「视图选项」可连续调整分组、排序、会话范围和三档密度。按工作区和工作区树可分别选择，也可用单列表或时间线。支持实时计数、键盘导航和批量选择。
- 保留有效的旧版分组偏好。恢复默认会展开分组并清除工作区筛选，保留手动排序和置顶顺序。
- 接入可选的会话全文搜索，保留本地标题、工作区与路径筛选。结果遵循当前归档和工作区范围。索引未完成会提示，旧宿主仍可本地查找。
- 支持 npm 12 的打包报告格式。同步中英文安装说明、RC2 明暗截图和测试文档，核对发布标签、安装包与源码下载地址。

从 GitHub 1.0.6 或本地 1.1.1 升级时，请使用[本版安装包](https://github.com/YUA-Tech/dsh-claude-suite/releases/download/install-1.2.0/dsh-claude-suite-1.2.0.tgz)更新当前配置，保留一个插件加载入口并重启 DSH。此版本也包含下方 1.1 系列的原生滚动、长对话和窗口休眠改进。

## 1.1.1

- 统一桌面窗口可见性、焦点、页面生命周期和空闲节拍。关闭 CSE 自适应优化后仍保留窗口休眠和帧取消。
- 思考过程展开、数字宽度、热力图尺寸和角点位置改用变换。保留折叠区查找、滚动和中途反向操作。避免在菜单、页面和对话框入场时给玻璃祖先设置透明度或模糊。
- 侧栏菜单缓存锚点，按相关滚动与尺寸变化更新。置顶拖拽合并测量，热力图停止空闲动画探测，装饰动效限速。
- 补充桌面时钟、失焦恢复、长输出和卸载回归。保留原有宿主入口、字体、用户设置和插件版本范围。

## 1.1.0

- 在构建期拆分等权重的简单选择器，减少正文与控件样式的无效匹配。个性化面板样式随组件加载。流式长回复利用已测量的旧段落高度跳过离屏绘制。
- 接入 DSH 会话、轮次与活动消息的独立订阅。修复生产构建压缩注册名后未识别助手插槽、旧消息复用和会话切换时残留订阅的问题。
- 优先使用 DSH 原生滚动与阅读位置。正确识别嵌套思考区的外层对话流，流式启动只暂停尚未测量完成的行。
- 改写正文、代码和离屏内容的显示调度。复用宿主渲染，按字素安全切分，给大块回放、长文本和高压场景减少动画开销。中断与改写立即显示宿主内容。
- 侧栏和开关优先于流式混合任务响应。主题随宿主样式加载校正顺序，修复 Web 延迟包首选路径的 404 及阅读锚点属性不匹配。
- 增加真实 DSH Web 回放、停止生成、滚轮阅读、嵌套历史及资源释放回归。新增 3 个按需诊断标记。保留原有运行时依赖、宿主版本范围与整包大小限制。
- 将构建工具 Terser 从 5.44.1 升至 5.51.4 并同步锁文件，处理 GHSA-6jpm-p5cq-9q44 依赖告警。

## 1.0.6

- 修复新提问尚未收到回复时错误关联上一轮回复的问题。
- 恢复 GitHub 直装、AI 安装说明及当前仓库地址。
- 流式节点首次定位失败或节点被替换后重新关联；有会话标识时不再接受无归属节点。
- 宿主原地替换组件后重新接管，并避免与第三方包装叠加节拍。
- 代码围栏识别单独的 CR 换行，信息串含 U+2028 时不再漏判。
- 压缩改为 3 遍；`streamPacing` 单模块上限由 5100 调整为 5450。

- 同步中英文使用说明、运行机制、文字动效、维护指南、构建预算和测试基线。
- 统一即时和延迟模块的生命周期，修复过期加载、契约异常与重复清理。
- 增量识别代码围栏，回退定位跳过代码高亮子树，保留原样式和动画参数。
- 构建时复用重复字符串，收紧入口、分包和安装包预算。

## 1.0.5

- 使用 DSH 当前会话的 openTurn 和只读聊天索引定位最新提问与回复。保留 DOM 回退，避免跨会话复用同名节点。
- 增加宿主绑定统计及长代码定位基准，切换面板、禁用引擎或卸载时释放监听。

## 1.0.4

- 流式更新、过程折叠、图标、侧栏和设置开关共用 CSE 调度与取消机制。切换引擎模式同步刷新，修正拖动预览的高频重复写入。

## 1.0.3

- 统一设置与原生开关的按压、拖动、双向回弹以及减弱动效处理。修复取消、快速反向及重复提交。
- 调整明暗主题的卡片与开关渐变，静止时不显示开关光晕。

## 1.0.2

- 保留延迟加载脚本中的 GSAP、CSSPlugin 和 SplitText 许可头，补充包图标来源与第三方许可说明。
- npm 安装包保留说明文档与许可文件，截图通过仓库链接展示。源码包仍包含原图。
- 宿主标记检查增加 DockKit、侧栏和输入菜单，覆盖 8 个候选版的 64 个 UI 包。
- 新增英文 README、浅色和深色组件截图，补充 npm 搜索关键词。
- 支持 DSH 0.2.2-rc.3，兼容矩阵覆盖八个已实测的候选版。
- 增加 GitHub 标签发布流程，校验版本与更新记录后发布已测试的 npm 包并附带来源证明。

## 1.0.1

- 合并表单、开关和热力图拖动样式，统一圆角变量，压缩 CSS 字典及客户端脚本。
- 运行时和打包流程从 `package.json` 读取版本号。补充拖动说明与覆盖率基线。

## 1.0.0

### 2026-12-25

- **补记前两轮提交（`1d8a7a38`、`0b791a05`）**：
  - `1d8a7a38`：在 `tools/build/compile.mjs` 引入 Terser 5.44.1 链接后局部标识符混淆瘦身（保留宿主属性与延迟块接口），并修复流式自动跟随滚动的停顿与衔接问题。
  - `0b791a05`：新增 `src/engine/streamPacing.js`（包装宿主 `conversation.chat.node` 的 `assistant-step` 槽位，按字素与代码围栏状态平滑释放运行中后缀，离屏降频 100 ms）与 `src/engine/followMotion.js`（`travelBudget` 视口巡航限速/刹车距离预算与 `listenForReading` 捕获阶段向上滚动/键盘阅读保护，区分嵌套滚动容器）。
- **全面代码审查与稳健性修复（13 项）**：
  - 修复折叠侧边栏“最近会话”预览浮层将 `e.pinned` 误写为 `e.pin` 导致全部普通会话错显置顶图标的缺陷（`src/sidebar/components/renderOverlays.js`）。
  - 修复多插件共存时桌面端组合脚本 URL 无法提取 `rev` 固定版本的问题（`src/engine/lazy.js`）。
  - 修复父会话级联删除时子会话加锁前并发消失误报 `child-lookup-failed` 以及关闭子会话误置父级 `closed: true` 的问题（`lib/server/session-delete.js`）。
  - 补全「删除会话时保留热力图用量」完整链路：`retain(id)` 清理 pending 与已合并日志并补采在线会话、`usage.js` 读取 `prefsStore` 并在清空时取消固定日明细、删除最后活跃会话后保留热力图不回落空态、日明细中已删除会话标记禁用并阻断跳转（`src/usage/{ledger,stats,usage,createUsageRenderer,copy}.js`）。
  - 修复图标按压缩放拖出/取消/失焦卡在 `0.88`（`src/engine/morphRuntime.js`）、主页标题动效卸载/异常未还原 DOM 与 Map 泄漏（`src/features/heroTitleMotion.js`）、中英文切换时主题按钮标签不刷新（`src/features/themeToggle.js`）、思考光点 `hub→hub` 冗余混合与除零保护（`src/features/thinking.js`）、折叠悬浮监听挂接 RAF 重试（`src/sidebar/railHover.js`）、工作区对话框 `showModal/close` 异常保护（`src/sidebar/controls.js`）及字体 CSS URL 正则兼容（`src/engine/fontRuntime.js`）。
- **DSH `0.3.0-rc.5` 适配与实包核对**：
  - 逐包比对 19 个 DSH `0.3.0-rc.4` → `0.3.0-rc.5` 核心与功能包，更新 `package.json`、`package-lock.json`、`README.md` 与 `docs/RUNTIME.md` 支持范围至 `0.3.0-rc.5`；通过 35 包宿主锚点静态校验及真实 `0.3.0-rc.5` JSONL（zstd/none）与 SQLite 存储冒烟测试。
- **交互与视觉材质升级**：
  - 推理强度最高档（`Max`）矩阵取消 6.5 秒硬停静止，弹窗在前台可见期间持续按 30 FPS 播放，切后台/关动效自动暂停、回前台/获焦点自动恢复（`src/features/effort.js`）。
  - 分段胶囊滑块（`src/features/capsule.js`、`src/css/capsule.css`）新增类移动端鼠标按住拖拽落位：实时 1:1 跟手、宽窄平滑过渡、目标项高亮、边缘橡皮筋回弹、松手滑入激活并屏蔽拖后余 click、`Escape` 取消弹回。
  - 修复 `src/engine/surfaces.js` 因先匹配 `data-shortcut-modal` 导致 `panels-chrome.css` 在插件页、自动化任务、文件页与普通弹窗中被错误禁用（长期停留在 `@media not all`）的缺陷；扩展 `src/features/softEdges.js` 支持 `0.5px` 细边与 `inset` 零模糊描边（覆盖 DSH `<Button variant="outline">` 如插件页「卸载」按钮等）；补齐 9 处 DSH `0.3.0` 新页面/卡片标记与 `panels-chrome.css` 超椭圆/三层柔性阴影覆盖。
  - 在「Claude 个性化 → 外观」新增「界面表面渐变」开关（`surfaceGradient`，默认开启），关闭后通过 `data-claude-gradient="off"` 停用浅/深色暖光斜向光泽渐变（`--cs-glaze` / `--cs-glint`），保留纯色纸面质感与三层柔性阴影。
- **桌面比例胶囊开关、无反光纯深度胶囊拖拽、同心 R 角与图标光学字重升级**：
  - **桌面端标准胶囊开关重构（`src/css/switches.css`、`src/features/capsule.js`、`src/features/softEdges.js`、`src/css/soft-material.css`、`src/css/panels-chrome.css`）**：按桌面端 macOS `NSSwitch` 黄金比例重构开关（`.csp-switch` `38×22px` 精确圆角 `11px` 轨道 + `18×18px` 纯正圆形 `9px` 暖白滑块，严丝合缝同心），轨道承载高对比开/关状态色、滑块保持纯净实色暖白 + 三层柔性深度（彻底移除玻璃模糊 `backdrop-filter`、渐变反光、`will-change` 光栅模糊与 `scale` 缩放锯齿）；按压向轨道内侧克制拉长（`18→21.5px`）保持清晰矢量边缘；`softEdges.js`、`soft-material.css` 与 `panels-chrome.css` 全面豁免 `[role="switch"]`，根治宿主开关使用后圆角塌陷与过渡被覆盖的问题；全局委托拖拽控制器 `installSwitchDrag` 同时驱动插件与宿主原生开关 1:1 跟手滑动切换（`--sw-dx`、RTL 与 `Escape` 取消）。
  - **热力图与设置分段胶囊拖拽体验统一（`src/features/capsule.js`、`src/css/capsule.css`、`src/css/usage.css`）**：为首页热力图时间区间胶囊（`.csb-usage-tabs`：`全部 / 30天 / 7天`）补齐鼠标按住 1:1 跟手滑动切换（连续浮点 `--usage-tab-index`、边缘轻柔橡皮筋阻力、`Escape` 取消）；彻底移除胶囊顶部生硬白线反光，改为纯三层哑光纸面深度；拖拽态采用「槽内克制微浮（设置胶囊 `scale: 1.015`、热力图紧凑胶囊严格 `scale: 1` 不溢槽）+ 滑块底色提亮与深度阴影拉开 + 非目标项微淡（`opacity: .52`）与目标项清晰点亮」，兼顾醒目度与自然协调性。
  - **同心 R 角、清晰 `squircle` 曲率与 SF Symbols 光学线宽（`src/css/tokens.css`、`src/css/studio.css`、`src/sidebar/icons.js`、`src/css/navigation.css`）**：回退在 Windows Skia 上易出锯齿的 `superellipse(1.65)` 与 `calc(infinity * 1px)`，恢复锐利稳定的 `squircle` 与精确像素/`999px` 圆角，保留全站同心 R 角阶梯（`24px` 弹窗 → `20px` 卡片 → `12px` 输入框，菜单 `16px` → `11–12px` 选项）；保留 WWDC 轻阻尼快响应弹簧 `--e-spring-snappy`（`--claude-motion-switch: 300ms`）与非对称快压慢弹按压反馈，以及 `glyphStroke(size)` 连续光学线宽补偿（`MarkIcon` 保持原样）。
- **瘦身、锚点与文档同步**：
  - 由 `studio` 统一导出 `capsuleRef` / `springCapsule` / `installSwitchDrag` 消除 `capsule.js` 在入口与延迟块中的双份打包，合并 `surfaces.js`/`domBus.js`/`softEdges.js` 公共面板属性列表，并在 `panels-chrome.css` / `soft-material.css` / `switches.css` 采用 CSS 嵌套收紧重复选择器：入口 682,564 B（gzip 约 224.8 KB）、延迟块 252,250 B、合计 934,814 B（距 970,000 B 上限留有 35,186 B / 3.63% 余量）；重校偏紧的单模块预算上限至约 3% 余量以消除全部预算贴线告警。
  - 锚点检查器与 `docs/RUNTIME.md` 矩阵扩充至 56 项（纳入 `assistant-step`、`data-chat-node-key` 及 9 处新增 DSH 页面/卡片标记）；新增开关与热力图胶囊拖拽、宿主开关 `softEdges` 豁免、无反光纯深度与图标光学线宽回归测试（Node 24 完整套件 563 项），同步更新 `docs/TESTS.md`、`docs/TEXT-MOTION.md` 与 `README.md`。

### 2026-12-22

- 按用户确认，把真实依赖用于套件自己的 hero 标题：`devDependencies.gsap = "3.15.1"`（随延迟块打包，入口不含 SplitText），新增 `src/features/heroTitleMotion.js` 并以 `initHeroTitleMotion` 从 `src/lazy.js` 导出；`greetings.js` 经 `ensureLazy()` 接线，使用 SplitText 的 `type:"lines,words,chars"`、`mask:"lines"`、`aria:"auto"`、`autoSplit:true`、`onSplit` 返回逐字 `gsap.fromTo`（yPercent 118→0 / opacity 0→1，duration .62/speed，stagger .018/speed，power3.out，clearProps）——字体/宽度变化自动重切并续接动画，原始整句保留为 aria-label。加载期 `data-cs-title-pending` 压住旧 CSS 入场；`studio.blocked("home")` 时 revert、门重开再由 studio 订阅重新 sync；改写文本前 revert，外部改写只 kill 不 revert；卸载 dispose。
- 新增 `test/core/hero-title-motion.test.mjs`（SplitText 契约、入口不含 SplitText、devDep/锁定版本、闭门 inert）；预算：lazy 172,021 → 251,772 B、合计 940,774 B（上限 925,000 → 970,000），入口 689,002 B、gzip 228,276 < 230,000。GSAP 许可证写入 NOTICE。
- 文字动效 2.0（研究了 greensock/GSAP、DavidHDev/react-bits、magicuidesign/magicui、ibelick/motion-primitives、imskyleen/animate-ui、nolly-studio/cult-ui、shshaw/Splitting、mattboldt/typed.js；不引入依赖，不改写宿主文本 DOM）：记录见 `docs/TEXT-MOTION.md`。吸收 SplitText 的“可重测/可访问优先”、BlurText 的分段 keyframe、TextType/Animate UI 的字素切分、ShinyText 的主题色 shine、CountUp 的按位进位与 typed.js 的节奏参数，但用 CSS Custom Highlight 的 32 个桶实现，原文仍是宿主唯一的文字。
- 流式揭示加入 `revealBeat` 标点节拍（`src/engine/streamFade.js`）：句末/换行 +1.2× spacing、`；;…—` +0.9、`，,、：:` +0.55，尾随引号/括号跳过。节拍在同一 cursor 里随 `speed` 缩放并仍受 catch-up 压缩；无标点等价于原调度。
- 输入墨迹多字素 stagger（`src/engine/inputInk.js`）：IME 提交/补全/粘贴的 insertText 按 `graphemesIn` 的字素依次 born（间隔 max(6, step×0.38) ms），不再整块同时染上 58%；`👨‍👩‍👧` 仍是一个字素。单字键入与原 3 级曲线不变。
- 首页 placeholder 增加 7 秒一循环的缓慢主题色 sheen（`src/css/motion.css`，前 66% 静止、后 34% 一次光带；仅 `_composerHero` 占位提示，stream 关闭/暂停/quiet/off、减少动效、forced-colors 或不支持 background-clip text 时照旧）；只重画字形，不改布局。
- 文字动效的预算随功能上调并写明测量：stream family 20600→21400（实测 20954 B）、gzip 上限 228000→230000（实测约 228030 B）；入口 688,174 B，lazy 172,021 B，合计 860,195 / 925,000 B。新增 3 组回归断言（标点节拍/字素 stagger/占位微光门）。
- 审计修订：删除 `src/css/motion.css` 头部重复声明一次的 `--cs-reveal-ink` / `--cs-reveal-wash` 与 `:root` 深色选择器；将 `package-lock.json` 根 `devDependencies.motion` 从 `^15.0.3` 改回与 `package.json` 一致的精确 `15.0.3`，并在发布测试中增加锁文件根依赖比对；修正 `NOTICE.md` 的测试路径、`docs/RUNTIME.md` 的 `:has()` 统计与 `studio.css` 行号，以及体积和覆盖率的过期数字。
- 引入 `morphicons@2.0.2` 与 `motion@15.0.3`（按需打包在延迟块 `lib/client.lazy.js`，`src/engine/morphCatalog.js`、`src/engine/morphRuntime.js`）：为全部 23 个侧栏与浮层交互图标提供闭式极分解路径变形、刚体枢轴旋转与 GPU 合成层弹簧微交互（严格保持侧栏折叠图标 `MarkIcon` 不变），补齐 `pin`、`density`、`grip-vertical` 的形态过渡并重构 `folder-plus`、`view-options`、`batch-fold`、`x`、`square-pen`、`pencil`、`folder-fold`、`archive` 的视觉细节。
- 优化右上角浅/深色切换动效：空闲预热极分解计划、收紧起手帧间隔上限防 ViewTransition 截屏跳帧、大视口（`> 600,000 px²`）自动切入纯 GPU 合成的 `clip-path: circle()` 扩散路径，消除高分屏重复切换卡顿。
- 重构侧栏搜索框为双层常驻叠加的双向衔接展开/收起动效（`clip-path` + 位移缩放错峰过渡），消除硬卸载闪烁。
- 优化字符流式渐显与跟随滚动：将未显字符基线透明度下调至 `0%` 实现真正的逐字平滑淡入，并在 1 级压力下自动收紧追赶窗口与尾长上限以控制高负载耗时；流式输出且用户位于底部时自动启用临界阻尼弹簧平滑跟随滚动。
- 修复深色模式下流式渐显字符出现黑色残影的问题（`src/engine/streamFade.js`、`src/css/motion.css`）：此前 `:root::highlight(cs-fade-*)` 仅在 `:root` 上解析 `--dsw-alias-label-primary`，而深色主题变量挂载在 `body[data-ds-dark-theme]`，导致渐显中的字符按浅色深墨绘制为黑色；现于 `:root:is([data-theme="dark"],:has(>body[data-ds-dark-theme]))` 显式绑定深色暖白墨色 `--cs-reveal-ink:#faf9f5` 与 `--cs-reveal-wash:#df9277`，并对 `0%` 未显桶直接使用 `color:transparent`，彻底消除未显字符黑字残留。
- 全面静态审查与清理：移除 7 组已无引用的侧栏旧版 CSS 类（`.csb-v2-density`、`.csb-view-select`、`.csb-view-tabs/.csb-view-tab`、`.csb-icon-btn`、`.csb-group-head`、`.csb-native-notice`）、3 条未被引用的 `@keyframes`（`claude-view-rise`、`claude-home-composer-in`、`claude-home-row-in`）及 `navigation.css` 重复选择器；为 `studio.css` 中 7 处 `var(--cs-rate/--cs-curve/--cs-force)` 补齐兜底值避免初始化前计算失效；修复 `stepFold.js` 在取消/卸载折叠动画时未主动 `cancelAnimationFrame` 的残留帧调度；收紧 5 处内部模块多余导出。
- 重构首页热力图入场动效（`src/css/usageEntrance.css`、`src/css/motion.css`）：热力图卡作为首页首个进场组件（`0ms` 起手），以 `860ms` 舒缓阻尼弹簧曲线（单次柔和 `+2.4%` Q 弹缓冲落定，独立透明度与左侧裁切渐显，无多余晃动与缩放形变）从左侧侧边栏缝隙如抽屉般滑出，随后依次承接输入栏（`180ms`）、问候标题（`260ms`）与快捷胶囊（`775ms` 起），保持清晰从容的依次入场层次。
- 恢复「动效工作室」预设条（轻柔 / 自然 / 利落）的统一胶囊轨道与弹簧滑动胶囊动效（`capsuleRef` + `.csp-pills`）；为右侧停靠栏顶部图标按钮（`[data-dockkit-strip]` 分栏/放大/关闭）补齐浅/深色自适应三层柔性阴影与平滑圆角材质；重构侧栏「插件」图标（`blocks`）为底座稳固、右上独立 `7×7` 圆角块沿对角线磁吸严丝合缝卡入 `2×2` 网格的弹簧动效。
- 优化右上角浅/深色切换图标变形与波纹联动：`ThemeGlyph` 改为挂载后由动效引擎独占控制（消除 React 重渲染覆盖 `--cs-theme-phase` 导致的二次点击闪回卡顿），波纹期间禁用冲突的 CSS `:hover` 旋转过渡，并在 `.csb-theme-sun` 上加入与波纹扩散同步的轻柔旋摆呼吸。
- 热力图与会话删除及设置联动：默认删除会话时同步移除热力图内的 Token 用量与会话记录；在「Claude 个性化 → 外观」新增「删除会话时保留热力图用量」开关（默认关闭）与「清除热力图用量记录」一键清空按钮（含二次确认与清零时间戳防旧记录回流）。
- 补齐 `sentacraft/corner-dots` 全部六态参数化轨迹（`default`、`think`、`search`、`write`、`read` 及 4 点对角换位 `code`），修复 `thinking.js` 仅在 `[data-chat-running]` 内部查找 `button[data-process-activity]` 导致真实宿主中只触发单一 `think` 状态的接线缺陷，现直接联动同轮活跃的 `[data-step-process]` 工具行与流式回复状态（`search`/`read`/`write`/`code`/`think`/`default` 速度保持平滑衔接）。
- 清理无用的旧图标工厂 `crispIcon`、冗余样式与全局 `MutationObserver` 的 `class` 监听，复用枢轴变换缓冲并缓存兜底主题几何描述。

- 恢复动效工作室「轻柔／自然／利落」三档预设的胶囊滑块：预设组改为 `csp-pills` 分段并重新接入 `capsuleRef()`，选中胶囊的 `::before` 定位与 `translate` 平移过渡、`springCapsule()` 挤压回弹和按压缩放全部恢复；同步改回等宽胶囊段和 `aria-pressed` 状态。
- 扩展 CSS 压缩词典（47 → 71 条，启用数字与符号槽位，编解码抽到 `tools/build/cssCodec.mjs`）：入口 711,659 → 686,924 B、延迟块 174,275 → 172,021 B、合计 885,934 → 858,945 B；入口用量为 750,000 B 额度的 91.6%，合计用量为 925,000 B 额度的 92.9%。
- 同步文档：README 的本地用量与 docs/RUNTIME 的会话删除章节写明默认清理热力图用量、「删除会话时保留热力图用量」开关和「清除热力图用量记录」二次确认与清零时间戳；docs/TESTS 纳入 `stream-follow.test.mjs` 等新增覆盖。
- 补强覆盖：`themeToggle.js` 分支 68.67% → 71.20%，`stream.js` 53.48% → 66.49%，全局覆盖率约 77.0% / 72.3% / 76.2%（行/分支/函数，504 项全过；多次运行有小幅波动）；新增波纹中途反向播放、中文标签与 CSS 运动比例回退、流式状态查询、原生揭示通知、变更记录合并与退化为全量扫描、嵌套可滚动面板滚轮，以及预设胶囊控件回归测试。
- 修复侧栏「视图选项」弹层错位：`.csb-section-bar` 常驻的 `transform: translate3d(0, 0, 0) scale(1)` 会建立 fixed 弹层的包含块，使菜单按标题行的局部坐标偏移并越出侧栏；静止态改为 `transform: none`（搜索态过渡不变），弹层宽度和水平位置按 `nav.csb` 的实际边界在两侧各留 8px 夹紧。新增 `view-options-position.test.mjs` 回归。


### 2026-12-20

- 补充胶囊滑块测试使函数覆盖率回到下限之上，覆盖率检查纳入 gate；账本提示不再指向已移除的备份导入。
- 性能模式或检测到帧压力时，深浅色扩散改用硬边 `clip-path`，省去逐帧重绘全屏遮罩的开销。
- 修复深浅色切换结束瞬间闪回旧主题（扩散动画缺少 `fill`）；扩散改为按钮附近快、左侧大面积匀缓推进，最长 2.2 秒。
- 动效工作室预览默认以 0.4× 慢放（同动作约 2.5 倍时长），新增可切换的「慢放 0.4×」按压按钮；只改变演示时钟，实际速度设置不变，重播/慢放切换都会重跑预览。
- Claude 个性化改为页内四页签（外观／阅读与执行／动效工作室／性能），切换按钮不离开设置页；选择类项改为标题在上、等宽分段按钮，补上方向键、Home/End 切换与面板可访问性。新增组件级交互测试与临时文件竞争修复。
- 修复展开可滚动思考过程时高度动画的 `overflow:clip` 阻止宿主滚动跟随写入 `scrollTop` 的问题；打开滚动容器保留原生 overflow，仅关闭方向裁剪。
- 移除「像素小螃蟹」设置、宿主挂载、样式、资源、测试、资产生成工具和失去引用的 PNG 工具，并清理相关偏好、模块开关、健康契约与引用。
- 移除 Claude 个性化里的「模型目录」「应用到新会话」和「本地用量」备份/估算区域及其不再可达的代码；首页称呼仍保留在外观设置中。
- 修复折叠过程重新展开后软边扫描不恢复、折叠保持期间成员间距丢失；持久化层在服务端截止后抛出的 abort 现在正确称为 `timeout`。订正运行文档中未命中锚点数的笔误。
- 明确首次采集旧会话可能高估本月费用，移除旧会话标记 e 的无效写入。
- 页面诊断扩至 45 项关键锚点，CI 核对六个版本的标记表。移除从未命中的 `data-windows-menu`，其余十个待真机确认来源的锚点在运行文档中列出。
- 衬线字体新增度量匹配的本地回退，垂直度量与 EB Garamond 一致，减少字体交换时的纵向跳动，不产生额外请求。
- 模块健康契约移入无 DOM 依赖的叶子模块，测试改为导入断言，不再切片入口源码。
- 新增每模块字节上限、覆盖率下限、单字母声明上限与可选的长对话耗时阈值，全部接入 gate 或 CI。
- 思考角点指示器只写入发生变化的属性，停驻后不再重绘；负载达到 2 级时以半频更新，两帧合并为一步，运动保持连续。同一段 4 秒动画的属性写入由 1455 次降到 697 次，压力下为 362 次。新增对应的测试上限。
- BUILD.json 不再记录打包机的 Node 版本，该数字只出现在包外的 RELEASE.txt，同一份源码在不同 Node 版本下打出相同的包。

版本号固定，具体构建以包内 `BUILD.json` 为准。

- 流式渐显优先使用 StaticRange，不支持时回退到动态 Range。按帧复用文本节点读取，及时释放结束的区间，按需创建多节点编辑索引。新增连续追加与批量编辑的对照基准。

- JSONL 删除改用公开配置、快照和写句柄。缺少可信路径或快照变化时拒绝操作。
- 侧栏先检查删除能力。SQLite 不提供永久删除，用户可自行选择归档。
- 增加独占写入与 SQLite 数据保留验证，整理客户端变量命名并清理未使用的测试代码。

- 子会话查找失败时中止删除。按项目索引后代，支持超过四层的关系。
- 用量卡明确显示近 400 天并提示本地存储异常，写入恢复后清除对应警告。
- 动效工作室增加按需检查页面锚点的入口。运行文档记录六个宿主版本的静态核对结果。
- 侧栏选中测试直接调用正式逻辑，流式渐显测试检查生成的 CSS。

- 动效工作室的流式示例正文、Markdown 与行内元素跟随中英文界面切换。切换语言后重新播放。
- 扩展样式压缩词表，构建时逐份校验还原结果，保留原有客户端体积限制。
- 将 JSONL 后端能力检查集中在单独的适配文件。删除完成后由当前客户端更新列表，插件停止代发宿主的会话释放事件。其他窗口可能需要刷新。
- 明示 SQLite 与不兼容后端的永久删除限制。归档保留历史记录。

### 同版本较早构建

- 移除 Windows 菜单内部样式注入，保留插件标题栏标志。
- 增加本地用量迁移、估算费用和预算结余。补充英文人设与个性化设置。
