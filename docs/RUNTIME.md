# 运行逻辑与模块边界

## 从入口定位行为

| 关心的行为 | 代码入口 | 约束 |
| --- | --- | --- |
| 服务注册 | index.js、cordis.patch.yml | 字体与删除路由分别按宿主可用服务注册 |
| 客户端装配 | src/main.js、src/app/entry.js、src/app/featureRegistry.js | 使用宿主模块加载器，生产入口为 lib/client.js |
| 样式级联 | src/css/index.js、src/css/tokens.css、src/features/tokens.js | 按入口拼接顺序检查覆盖，主题令牌与深色规则配套 |
| 会话列表 | src/sidebar/components.js、components/、storage.js、batch.js、actions.js | 宿主维护会话状态，批量动作去重后按序执行，每项重新核对可见性与活动会话 |
| 用量视图 | src/usage/usage.js、createCardMount.js、createUsageRenderer.js、ledger.js、numbers.js | 分开处理展示、记录与数值转换 |
| 动效工作室 | src/features/createStudio.js、src/features/capsule.js、src/css/capsule.css、src/css/switches.css、src/css/studio.css | 三档预设与设置分页/选项条共用 `capsuleRef()`（由 `studio` 统一导出供延迟块复用，不再跨包重复打包），支持点击滑动、挤压回弹与鼠标按住拖拽落位；首页热力图 `.csb-usage-tabs` 与全部插件/宿主开关（`38×22px` 桌面纯哑光深度比例、`18×18px` 纯圆滑块）由 `installSwitchDrag` 统一提供 1:1 跟手拖拽与 `Escape` 取消，无反光白线与玻璃模糊。动效关闭或减少动态效果时仅保留状态与位置对齐 |
| 流式文本 | src/engine/stream.js、streamPacing.js、streamTiming.js、paneTail.js、followMotion.js、streamFade.js、streamGraphemes.js、createStreamIndex.js | `streamPacing.js` 包装宿主 `conversation.chat.node` 的 `assistant-step` 槽位，按字素与代码围栏状态平滑节拍释放末尾增量；`followMotion.js` 提供 `travelBudget()` 限速/预留刹车距离与 `listenForReading()` 向上滚轮/键盘阅读保护（识别嵌套滚动容器）；`streamFade.js` 使用 32 个高亮分组逐字淡入 |
| 平滑材质与渐变 | src/engine/surfaces.js、src/features/softEdges.js、src/css/tokens.css、src/css/panels-chrome.css、src/css/soft-material.css、src/css/material-light.css | `tokens.css` 统一 `--claude-corner-shape: squircle` 与同心 R 角阶梯；`surfaces.js` 按需切换面板/设置/浮层三组可选样式表；`softEdges.js` 检测四边 `≥0.45px` 边框与 `inset` 零模糊描边（跳过 `[role="switch"]` 保护胶囊开关几何）并转为平滑超椭圆与三层柔性阴影；`material-light.css` 的暖光光泽渐变由「界面表面渐变」（`data-claude-gradient="off"`）控制开关 |
| 图标变形 | src/engine/morphCatalog.js、src/engine/morphRuntime.js、src/sidebar/icons.js、src/css/iconMotion.css | 随延迟块 `lib/client.lazy.js` 加载；Morphicons 2.0.2 负责 23 个交互图标与主题切换的极分解路径变形，Motion 15.0.3（`motion/mini`）负责侧栏图标的 GPU 弹簧微交互，`icons.js` 以 `glyphStroke(size)` 按 SF Symbols 光学字重原则补偿不同尺寸线宽，`MarkIcon` 明确排除 |
| 指示器 | src/engine/cornerDots.js | 六种状态为 default、think、search、write、read、code。 |

### 文字动效 2.0（按 8 个开源库的研究取舍）

- 流式揭示：`revealBeat()` 按一段 reveal unit 的结尾标点插入节拍——句末 `。！？.!?` 与换行 `+1.2 × spacing`，`；;…—` +0.9，`，,、：:` +0.55；跳过尾随引号/括号。它仍计入同一 `cursor` 及 catch-up 压缩，跟 `speed` 缩放。无标点单位权重 0，行为与原调度等价。
- 输入墨迹：`inputInk.add` 用 `graphemesIn` 把一个多字素 insertText（IME 提交/补全）按字素依次排 born（间隔 `max(6, step*0.38)` ms），尚未到 born 的字素只在 tick 里排下一次 deadline，不提前入桶。最多 32 个在途，每桶仍 ≤8；单字键入路径和 3 级 `cs-typed-0..2` 曲线不变。
- 首页占位提示：仅在 `prefers-reduced-motion:no-preference`、`forced-colors:none`、支持 `background-clip:text`、`data-cs-motion=on`、stream 模块未关、未暂停、CSE 非 quiet/off 时，`[class*="_composerHero"] [data-composer-placeholder]` 有 7 s 一次的光带（前 66% 静止在 caption，后 34% 从左扫过），只重画字形，不改文本节点、行数或布局；active 单行 placeholder 不套用。变量来源为 `--dsw-alias-label-caption` / `--dsw-alias-label-secondary`，无固定色值。
- 研究记录与 8 个库的对照见 `docs/TEXT-MOTION.md`；本轮没有引入任何第三方文字动效依赖、也没有把宿主文本拆成 span。
- 追加（用户确认后）：**hero 标题**用真正的 GSAP 3.15.1 + SplitText 3.15.1（延迟块 `lib/client.lazy.js` 的 `initHeroTitleMotion`，`src/features/heroTitleMotion.js`）：`autoSplit` + `onSplit` + `mask:"lines"` + `aria:"auto"`。加载期 `data-cs-title-pending` 抑制旧 CSS 入场，失败移除后回退；`studio.blocked("home")` 为真时不拆并 `revert`，重开由 studio 订阅 `sync`；改写文本前 `revert`，外部改写只 `kill`；卸载 `dispose`。入口不含 SplitText。

## 用量卡稳定性

热力图依赖侧栏发布的会话行与标题锚点，下列边界用于避免瞬时状态造成闪烁或重建：

- 会话列表未就绪时侧栏不发布空行。收到空列表后，卡片保留已有网格 1.2 秒，超时仍为空才进入空状态，期间数据恢复则原样更新。
- 标题锚点丢失时卡片先隐藏并失去焦点，保留固定日期与展开状态，宽限 0.6 秒后才销毁，锚点恢复则复用同一卡片。
- 跨天由一个对准下一个本地零点的一次性定时器触发无动画重绘，不再依赖 60 秒轮询，也不受回复流式输出时轮询暂停的影响。
- 热力图的周数列随弹窗可用宽度收缩：单元格不小于 8px，最少 8 周、最多 18 周。收缩时标题（近 N 周）与统计窗口同步按显示的周数计算；30 天与 7 天区间不受影响。迷你药丸态不显示热力图，不参与计算。
- 用量卡每 60 秒刷新一次，跨天后到下次刷新前网格仍显示前一天。此时切换区间，会先无动画提交新的一天，再测量并播放区间动画，避免整体顺移一天与区间切换叠成两次动作。
- 布局档位有 12 像素滞回：已处于完整、紧凑或展开弹层的状态，需要明显缩小才会降档。全新进入仍使用严格阈值。滚动隐藏阈值为 8 像素，回到 2 像素以内才重新显示。

## 推理强度

宿主模型菜单提供至少两个可识别的推理等级时，`src/features/effort.js` 绑定原生选项。拖动时预览，松开指针提交一次，取消手势恢复原选项。支持会话模型目录时，点选、拖动松手和方向键直接保存，菜单保持打开。Esc 返回上一级，已保存的选择保留。旧版宿主缺少接口时显示确认提示，回车、空格或点击外部提交，Esc 取消预览。

最高档的画布由 `src/features/effortMatrix.js` 绘制。几何数据按设备像素宽度与像素比复用，同列复用亮色及暗色透明度。入场阶段逐帧计算透明度，稳定后直接使用列缓存。动画目标为每秒 30 帧，弹窗在前台可见期间持续流畅播放；切入后台（`visibilitychange`）或关闭动效时立即停帧，切回前台或重新获得焦点时自动恢复。

## 流式节拍与阅读保护

- **宿主槽位节拍（`src/engine/streamPacing.js`）**：按需包装宿主 `conversation.chat.node` 插槽中 `key === "assistant-step"` 的唯一组件（仅限 `dsh-client-ui-chat` / `dsh-client-ui-conversation` 注册方），且只拦截 `status === "running"` 且新文本严格以前一次为前缀的增量后缀；纠错改写、工具切换、中断或终态直接透传原节点。正文按 `Intl.Segmenter` 字素边界平滑推进，通过 `[data-chat-node-key]` 绑定当前行并借 `IntersectionObserver` 在离屏时降频到 100 ms；检测到围栏代码块（`scanFence`）或大块积压（> 2048 字符）时整批释放，避免反复重解析半截代码。
- **距离预算与阅读保护（`src/engine/followMotion.js`）**：`travelBudget(distance, viewport, elapsed, previousRate)` 按视口高度计算巡航上限与匀减速刹车距离，限制单帧跟随滚距而不改宿主行高；`listenForReading()` 在捕获阶段监听向上滚轮及 `ArrowUp` / `PageUp` / `Home` 键，若事件落点在具备独立滚动余量的嵌套容器内则不误中断主对话跟随，否则立即让出滚动控制权给用户阅读。

## 会话绑定

`stream.js` 的 flushPanes 先按面板收集快照和滚动位置，再更新属性。局部刷新保留空快照，以便清理已消失的回复。宿主索引不可用时，`paneTail.js` 逆序查找并跳过 pre 内部的高亮节点。遍历达到限制后仍可通过选择器回退。

`src/engine/chatBinding.js` 按面板、会话 ID 与绑定对象识别当前会话。订阅 `openTurn`，不订阅整条事件流。只读 `target("chat").getSnapshot()` 中的顺序与节点类型，最多反查 48 个键。原生行缺失、折叠隐藏、宿主服务异常时回退到 DOM 定位。聊天区仍由宿主渲染。

`window.__CLAUDE_SUITE_ENGINE__.snapshot().stream.chatBinding` 中，panes 表示已绑定面板，signals 表示收到的轮次变化，hits 是索引成功定位次数，reused 按复用的行计数，fallback 是回退次数，errors 是接口异常次数。禁用流式模块后统计可能不存在。运行 `node tools/bench/bench-chat-binding.mjs` 检查定位成本，可选参数为带有构建依赖的宿主 chat-snapshot-builder.ts 路径。

## 帧与事件

诊断入口 `window.__CLAUDE_SUITE_ENGINE__.snapshot()` 中的 `frameRequests` 按 stream、process、icons、sidebar、switches 累计本次启动后各接口受理的请求数，包含取消的任务。多个请求可共享一帧。`load` 表示当前策略等级（0 常规、1 精简、2 高压），与实测压力 `motion.pressure` 分开。关闭调度后保留原生逐帧执行和取消，重新启用时刷新活动会话。

`cse.js` 统一管理帧调度。流水线先读取和测量，再计算、写入，最后处理混合任务。低优先级任务按入队顺序执行。下表给出低优先级队列的软预算。每帧可用时间取单帧上限与距截止位置的剩余时间两者较小值。回调晚到会压缩预算。同步任务无法中途暂停。

| 模式 | 单帧上限 | 截止位置 | 队首允许延期 |
|---|---:|---:|---:|
| 品质 | 40% | 75% | 2 帧 |
| 自适应，正常 | 35% | 65% | 3 帧 |
| 自适应，中等压力 | 25% | 57% | 4 帧 |
| 自适应，高压力或性能 | 18% | 50% | 5 帧 |
| 关闭 | 新任务直接使用宿主 RAF | 无 | 无 |

超过等待阈值时，若当帧尚未执行低优先级任务，允许队首一个任务超预算启动。积压时后续任务可能等待更久。切换档位保留入队时间，下一批按新策略执行。关闭时旧队列一次收尾。snapshot() 的 lowPolicy 和 lowPending 可查看当前策略及队列数量。

思考角点指示器在负载压力达到 2 级时改为每两帧推进一次，单步时长覆盖两帧，运动速度不变；停驻到中心后不再重绘，只在动效工作室的力度改变时重画一次。

性能档保留首页卡片与输入区入场，取消热力图逐格入场，并沿用较低的装饰动画上限。自适应高压力时仍可转为静默。系统减少动态效果和后台暂停优先。关闭针对 CSE 调度和相关优化，插件主题和独立动效仍可运行。上述参数为初始调校值，未在完整 DSH 桌面客户端标定。

取消任务或停止实例会阻止后续阶段继续写入。

`domBus.js` 合并观察需求。`mutations.js` 按监听类型筛选记录，混合类型保留到达顺序。引擎关闭优化时仍按订阅类型投递。回调中移除订阅或重启引擎会中断失效的投递。

`resources.js` 管理同步安装事务。安装抛错时逆序释放资源，回滚中新增的清理函数立即执行。检查运行状态可调用 `window.__CLAUDE_SUITE_ENGINE__?.snapshot()`，观察待处理任务、资源、布局和投递计数。

## 会话删除

`POST /api/claude-suite/session-delete` 通过宿主认证连接注册。宿主负责访问控制。请求类型为 `application/json`，UTF-8 正文最多 4096 字节，字段为 `sessionId`。同一实例对同一 ID 同时只处理一个请求。服务端自带 25 秒截止时间，早于客户端的 30 秒超时，到期后只会在首个文件删除前停止，并返回 `timeout`。

侧栏安装时向同一路由发送只读的 `{"operation":"capabilities"}`，该请求不含会话 ID，也不打开写句柄。仅收到明确的 `permanentDelete: true` 后显示永久删除入口。能力未知、服务不可达与不支持分别显示提示。网络恢复时重试不可达的服务。客户端的能力状态不授权操作，实际删除仍由服务端重新检查。

JSONL 路径边界取自后端公开配置 `config.root`，要求绝对路径。插件不会从待删除文件倒推可信根目录。所有已落盘的日志必须有 `stat` 提供的 JSONL 位置。SQLite 的共享存储、归档和迁移状态由宿主管理，插件不执行 SQL，也不删除数据库文件。

`installSessionDelete` 允许可信的服务端调用者显式注入 `deletionProvider`。同步方法 `available(ctx)` 必须返回 true，异步方法 `remove(ctx, id, signal)` 须负责活动检查、子会话、持久化与登记清理，并返回现有路由的结果结构。若其拒绝或抛错，插件不会转用文件删除。发布入口没有绑定假设中的宿主 API。

1. 通过持久化快照核对活动状态和会话所有权。优先使用显式的 `resolveChildren`，其次使用宿主的 `listChildren(id)`。标准 JSONL 后端用公开的 `list({signal})` 一次索引旁支与子代理，并按 `parentSession` 跟踪关系。后备目录扫描仅用于没有公开枚举的后端，兼容 `parentSessionId`、`parentId`、`parent`，也可用 `parentOf` 自定义。同一链路 ID 重复、成环、超过上限或已知关系无法复核均中止。宿主列表可能跳过无法读取的日志，这些文件可能残留。所有已识别的子会话与父会话均先完成预检。
2. **先预检、后关闭**。空闲会话只有在目录布局、日志代数、活动状态都通过后才会被自动关闭，且只有能确认生命周期的空闲会话才能关闭。关闭之后仍可能因写入租约被占用或竞态而失败，此时响应带 `closed: true`，客户端据此提示并重新打开用户正在看的会话。
3. 调用公开的 `open(id, "write", {signal})`，核对返回的 ID 和写权限，再复查快照版本、文件大小、目录和活动状态。宿主可能在写打开时迁移旧格式；快照有变化就中止并要求重试。`artifacts.js` 只处理匹配规则的 JSONL、压缩日志及迁移临时文件，最后删除主日志。旁支与子代理会话先删，父会话最后删。每个确认删除的后代都会通知发起端清理用量，即使之后有其他会话删除失败。已消失的日志（`ENOENT`）直接跳过。
4. 全部日志删除后，在持有租约时清理目录：目录只剩 `session.lock` 时删除锁文件并 `rmdir`；有无法识别的文件则原样保留，响应带 `leftover`（文件数）。`pruneLockFile: false` 可保留锁文件。清理失败只会让目录留着。项目目录由同项目的其他会话共用，永远不删。
5. 首个日志成功删除前响应取消。已提交的删除无法回滚。后续日志删除失败时返回 `partial`、`removed` 和 `remaining`，此时不发移除事件也不清工作区登记，因为主日志最后删除，会话仍可读取。重试会继续删除剩余部分。遇到占用时，Windows 上按 25、75、150、300、600、1000、1500 毫秒重试，约 3.6 秒后才报 `file-in-use`。文件检查与按路径删除之间存在时间间隔，存储根目录应由可信宿主管理。
6. 在 finally 中调用写句柄的 close()，包括取消和复查失败时。宿主自行负责会话生命周期事件。插件不代发移除事件，其他窗口可能需刷新。`registry.js` 并行处理取消置顶、取消归档和工作区关联清理。最多同时执行四个解除关联操作。会话重开或清理超时后停止发起新操作，已提交的宿主调用可能继续完成。
7. 无法删除时，`unsupported-artifact` 带 `detail`（`links`、`location`、`path` 等），界面据此说明原因：链接或异常文件、非标准 JSONL 存储、目录位置不符。

客户端以响应体的 `ok` 判定业务结果，成功后派发 `claude-suite:session-removed` 事件。默认（`retainDeletedUsage: false`）下，用量账本据此移除该会话的 Token 与会话记录（用墓碑键 `claudeSuiteTokenLedger:forgotten:v1` 防止其他标签页的旧日志把它加回来，400 天后过期）；若用户在「Claude 个性化 → 外观 → 用量热力图」中开启了「删除会话时保留热力图用量」（`retainDeletedUsage: true`），则改为标记 `retained` 并保留其历史 Token 与会话数统计。点击「清除热力图用量记录」会派发 `claude-suite:usage-clear`，清空账本并记录 `clearedAt` 时间戳以忽略清零前的旧会话。等待超时无法确认删除结果，应刷新列表核对；重复删除是安全的，已不存在的会话返回 `alreadyGone`。

批量删除复用单个删除的路径，逐个串行执行。运行中、有后台任务和当前打开的会话会被跳过。

附件和缓存不在删除范围内：宿主的附件库按内容哈希存储、只读且没有删除接口，会话中的图片和文件会一直保留。确认框已提示这一点。

## 宿主兼容边界

侧栏先检查单实例插槽是否已有提供者。默认安装补丁仍会停用原生侧栏，插件不会在运行中改写宿主配置。缺少增强服务或初始化失败时，安全侧栏通过 uiWorkspace 提供新建、打开会话操作。主插槽服务本身不可用时无法渲染侧栏。恢复原生侧栏需要撤销安装补丁对 ui-sidebar 的停用，同时停用本插件的侧栏。左右栏定位优先使用右栏和底部插槽标记及相邻结构，旧版保留类名回退，无法确认布局时交由宿主控制。

关闭空闲会话的逻辑隔离在 lib/server/session-lifecycle.js。可向 installSessionDelete 的第二参数传入同步 resolveIdleClose(ctx, request) 解析器。它只应返回与指定 agent 和 session 绑定的关闭函数。拒绝或异常均中止本次删除。默认适配器先通过 Cordis getEffects 检查作用域，旧版本回退到内部列表。宿主未向插件公开单会话释放句柄，默认适配器仍需匹配控制器的内部生命周期标签及句柄。发现重复、运行中、会话已替换或无法确认关闭时保留日志。未打开的会话无需查询此控制器。

空闲会话自动关闭仍依赖 Cordis 生命周期元数据及宿主作用域标签。无法唯一确认归属时拒绝关闭。这部分与 JSONL 的持久化接口分开维护。

## 宿主视觉锚点核对

按 package.json 列出的 8 个 DSH 候选版，逐版核对 8 个 @deepseek-ai/dsh-client-ui- 开头的包。C、L、V、P、M 分别代表 chat、layout、conversation、primitives、context-menu，D、S、T 代表 dockkit、sidebar、input-trigger。表中的短横线表示在所查源码内未检出。静态命中不能证明运行时节点一定可见，也不能验证完整选择器、CSS 哈希或布局。

在动效工作室的模块健康状态中点击“检查当前页面锚点”。仅抽查 56 个关键选择器（含 `assistant-step`、`data-chat-node-key` 与 9 处 DSH 面板/页面标记），不代表全部宿主 DOM 兼容。检查只在点击时执行，不追加常驻监听。首页、运行中、菜单、插件市场、连接器、审批卡和 Windows 标题栏等场景不一定同时出现。缺少标记时先确认场景，再检查具体选择器。宿主设置窗口可能遮挡或卸载部分节点。

复核方法为将对应包解压至 ROOT/版本/client-ui-包名/package，运行 `npm run check:anchors -- ROOT --check`，比较下表。CI 自动下载这 64 个指定版本的包并核对，差异需人工复核。

| 标记 | 0.2.2-rc.3 | 0.2.2-rc.4 | 0.2.2-rc.5 | 0.3.0-rc.1 | 0.3.0-rc.2 | 0.3.0-rc.3 | 0.3.0-rc.4 | 0.3.0-rc.5 |
|---|---|---|---|---|---|---|---|---|
| `composerHero` | V | V | V | V | V | V | V | V |
| `titleGroup` | V | V | V | V | V | V | V | V |
| `data-composer-placeholder` | V | V | V | V | V | V | V | V |
| `data-composer-card` | VT | VT | VT | VT | VT | VT | VT | VT |
| `data-composer-input` | V | V | V | V | V | V | V | V |
| `--dsh-model-anchor` | – | – | – | – | – | – | – | – |
| `data-conversation-session` | V | V | V | V | V | V | V | V |
| `data-conversation-scroll` | CV | CV | CV | CV | CV | CV | CV | CV |
| `data-conversation-content` | V | V | V | V | V | V | V | V |
| `data-chat-flow-kind` | C | C | C | C | C | C | C | C |
| `assistant-step` | C | C | C | C | C | C | C | C |
| `data-chat-group-part` | C | C | C | C | C | C | C | C |
| `data-chat-flow-key` | C | C | C | C | C | C | C | C |
| `data-chat-node-key` | C | C | C | C | C | C | C | C |
| `data-chat-history` | C | C | C | C | C | C | C | C |
| `data-chat-turn` | C | C | C | C | C | C | C | C |
| `data-code-block-banner` | CP | CP | CP | P | P | P | P | P |
| `data-chat-running` | C | C | C | C | C | C | C | C |
| `data-streaming` | C | C | C | C | C | C | C | C |
| `data-step-process` | C | C | C | C | C | C | C | C |
| `data-step-process-content` | C | C | C | C | C | C | C | C |
| `data-step-process-icon` | C | C | C | C | C | C | C | C |
| `data-process-activity` | C | C | C | C | C | C | C | C |
| `data-turn-process-member` | C | C | C | C | C | C | C | C |
| `sidebarCol` | L | L | L | L | L | L | L | L |
| `data-sidebar-drawer` | L | L | L | L | L | L | L | L |
| `data-sidebar-collapsed` | LS | LS | LS | LS | LS | LS | LS | LS |
| `data-dockkit-pane` | D | D | D | D | D | D | D | D |
| `data-dockkit-pane-active` | D | D | D | D | D | D | D | D |
| `data-rightbar-col` | L | L | L | L | L | L | L | L |
| `data-rightbar-collapsed` | L | L | L | L | L | L | L | L |
| `data-windows-titlebar` | CLVDS | CLVDS | CLVDS | CLVDS | CLVDS | CLVDS | CLVDS | CLVDS |
| `data-interaction-prompt` | – | – | – | – | – | – | – | – |
| `data-permission-prompt` | – | – | – | – | – | – | – | – |
| `data-approval-card` | – | – | – | – | – | – | – | – |
| `data-approval-key` | V | V | V | V | V | V | V | V |
| `data-question-key` | – | – | – | – | – | – | – | – |
| `data-plan-review-key` | – | – | – | – | – | – | – | – |
| `data-action-card` | – | – | – | – | – | – | – | – |
| `data-global-panel` | L | L | L | L | L | L | L | L |
| `data-plugin-panel` | – | – | – | – | – | – | – | – |
| `data-market-detail` | – | – | – | – | – | – | – | – |
| `data-connector-page` | – | – | – | – | – | – | – | – |
| `data-custom-server-page` | – | – | – | – | – | – | – | – |
| `data-guide-page` | – | – | – | – | – | – | – | – |
| `data-desktop-onboarding` | – | – | – | – | – | – | – | – |
| `data-conversation-tabs` | V | V | V | V | V | V | V | V |
| `data-sidebar-toggle` | S | S | S | S | S | S | S | S |
| `data-sidebar-opener` | S | S | S | S | S | S | S | S |
| `headerUtilities` | VS | VS | VS | VS | VS | VS | VS | VS |
| `data-chat-motion` | C | C | C | C | C | C | C | C |
| `data-dragging` | LVS | LVS | LVS | LV | LV | LV | LV | LV |
| `data-shortcut-modal` | PS | PS | PS | PS | PS | PS | PS | PS |
| `data-trigger-menu` | T | T | T | T | T | T | T | T |
| `data-context-menu` | PM | PM | PM | PM | PM | PM | PM | PM |
| `data-anchor-side` | P | P | P | P | P | P | P | P |

新增的 5 个标记在 8 个版本均命中。DockKit 的 TabLayout 和 TabPanel 按选中状态标记面板，SidebarRoot 和 HeaderLeadingControls 提供侧栏开关，输入触发菜单由 MenuView 渲染。插件替换宿主侧栏后，原生开关可能不存在。

表中未命中的 13 个标记里，有 9 个在 0.3.0-rc.5 的功能专包中核对过。plugin-manager 和 plugin-market 分别提供 data-plugin-panel 和 data-market-detail，user-questions 提供 data-question-key 和 data-plan-review-key，action-cards 提供 data-action-card，connectors 提供 data-connector-page 和 data-custom-server-page，agent-preset 和 settings-account 分别提供 data-guide-page 和 data-desktop-onboarding。

其余 4 个仍需按场景复核。打开模型菜单时检查 --dsh-model-anchor，在交互、权限请求和审批卡出现时分别核对 data-interaction-prompt、data-permission-prompt 和 data-approval-card。0.3.0-rc.5 的 client-ui-approval 在 ApprovalCard.tsx 中使用 data-approval-key，不能据此确认 data-approval-card。仅为检查界面时无需批准请求。

## 样式性能注意

`src/css` 共 53 行、64 处 `:has()`，分布在 17 个文件。`:has()` 的代价取决于它被重新求值的频率和它要检查的子树大小，而不只是数量。现有写法都把检查限制在一个很小的子树里，所以没有做替换：把它改成 `data-*` 或类开关需要改宿主 DOM 的写入点，收益无法在真机之外验证，反而可能改变视觉结果。

| 位置 | 场景 | 求值范围 | 结论 |
|---|---|---|---|
| `stream.css:21` | 流式最后一段的尾部渐隐 | 仅 `[data-streaming] > :last-child`，但会检查该段的后代 | 唯一的高频项。若真机追踪显示样式重算尖峰，改为由流式控制器在段落上打标记，去掉 `:not(:has(...))` |
| `conversation.css:73-74`、`:81` | 右栏拖动与布局动画 | 仅 `[data-animating]` 元素 | 只在动画期间求值，保留 |
| `effort.css:18-19` | 力度菜单分组 | 菜单内按钮 | 菜单打开时才出现，保留 |
| `studio.css:172`、`:177` | 复制按钮图标 | 单个按钮 | 保留 |
| `settings.css:180-187` | 输入行 hover / focus | 悬停行 | 只在交互时求值，保留 |
| `usage.css:121` | 用量热力图选中态 | 单元格 | 保留 |
| 其余（`accessibility`、`composer-menus`、`layout`、`motion`、`navigation`、`panels*`、`shell`、`sidebar`） | 一次性布局或主题态 | 小子树 | 保留 |

新增样式时遵守两条：`:has()` 只放在已经由本插件限定的子树里，不要挂在 `body`、`#root` 这类大范围选择器上；若需要在流式文本或滚动回调中频繁命中的元素上使用，先用 Chrome Performance 面板量一次，再决定是否改用标记。

### 内部模块边界

侧栏入口保存 React 状态并保持 Hook 顺序。useSidebarRows 负责筛选分组，useSidebarEffects 负责订阅和清理，useSidebarDrag 处理拖拽，useRowMotion 处理列表位移，useSelectionSlide 处理选中迁移，useRailTransition 处理折叠，useSidebarMotionCleanup 回收动效资源。行、导航、浮层各自生成视图。用量卡的挂载和渲染共享单个实例的可变状态。流式控制器按实例创建文本索引，字素边界计算可独立测试。

构建时 privateBindings 使用 Acorn 核对唯一导入方、单次调用和字段名称，允许调整字段顺序。匹配时省去临时参数对象。仅限这些入口专用的辅助函数，不得跨入口复用转换后的签名。带 _private 后缀的字段只用于包内，不能出现在宿主接口、持久化数据或动态字符串访问中。发布预算按拆分前的功能合计。
