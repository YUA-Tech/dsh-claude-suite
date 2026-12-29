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
| 流式文本 | src/engine/stream.js、chatBinding.js、chatSignals.js、chatViewport.js、streamPacing.js、streamTiming.js、streamClock.js、fadeBridge.js、streamFade.js | 从宿主会话取得更新，在活动助手行提交后合并增量。正文内容归 DSH 管理。 |
| 平滑材质与渐变 | src/engine/surfaces.js、src/features/softEdges.js、src/css/tokens.css、src/css/panels-chrome.css、src/css/soft-material.css、src/css/material-light.css | `tokens.css` 统一 `--claude-corner-shape: squircle` 与同心 R 角阶梯；`surfaces.js` 按需切换面板/设置/浮层三组可选样式表；`softEdges.js` 检测四边 `≥0.45px` 边框与 `inset` 零模糊描边（跳过 `[role="switch"]` 保护胶囊开关几何）并转为平滑超椭圆与三层柔性阴影；`material-light.css` 的暖光光泽渐变由「界面表面渐变」（`data-claude-gradient="off"`）控制开关 |
| 图标变形 | src/engine/morphCatalog.js、src/engine/morphRuntime.js、src/sidebar/icons.js、src/css/iconMotion.css | 随延迟块 `lib/client.lazy.js` 加载；Morphicons 2.0.2 负责 23 个交互图标与主题切换的极分解路径变形，Motion 15.0.3（`motion/mini`）负责侧栏图标的 GPU 弹簧微交互，`icons.js` 以 `glyphStroke(size)` 按 SF Symbols 光学字重原则补偿不同尺寸线宽，`MarkIcon` 明确排除 |
| 指示器 | src/engine/cornerDots.js | 六种状态为 default、think、search、write、read、code。 |

### 文字动效 2.0（按 8 个开源库的研究取舍）

- 流式揭示：`revealBeat()` 按一段 reveal unit 的结尾标点插入节拍——句末 `。！？.!?` 与换行 `+1.2 × spacing`，`；;…—` +0.9，`，,、：:` +0.55；跳过尾随引号/括号。它仍计入同一 `cursor` 及 catch-up 压缩，跟 `speed` 缩放。无标点单位权重 0，行为与原调度等价。
- 输入墨迹：`inputInk.add` 用 `graphemesIn` 把一个多字素 insertText（IME 提交/补全）按字素依次排 born（间隔 `max(6, step*0.38)` ms），尚未到 born 的字素只在 tick 里排下一次 deadline，不提前入桶。最多 32 个在途，每桶仍 ≤8；单字键入路径和 3 级 `cs-typed-0..2` 曲线不变。
- 首页占位提示使用静态渐变与 7 秒一次的分段透明度变化。仅在允许动效、支持文字裁剪且处于前台时启用。
- 流式正文由宿主维护。插件保留原有文本节点和选区。实现沿革见[文字动效](TEXT-MOTION.md)。
- 首页标题使用延迟包中的 GSAP 3.15.1 和 SplitText。只在入场时拆字，禁用 autoSplit，避免聊天时因新字体加载或首页尺寸变化而重新拆字。入场结束恢复原文本。

## 用量卡稳定性

热力图依赖侧栏发布的会话行与标题锚点，下列边界用于避免瞬时状态造成闪烁或重建：

- 会话列表未就绪时侧栏不发布空行。收到空列表后，卡片保留已有网格 1.2 秒，超时仍为空才进入空状态，期间数据恢复则原样更新。
- 标题锚点丢失时卡片先隐藏并失去焦点，保留固定日期与展开状态，宽限 0.6 秒后才销毁，锚点恢复则复用同一卡片。
- 跨天由一个对准下一个本地零点的一次性定时器触发无动画重绘，不再依赖 60 秒轮询，也不受回复流式输出时轮询暂停的影响。
- 热力图的周数列随弹窗可用宽度收缩：单元格不小于 8px，最少 8 周、最多 18 周。收缩时标题（近 N 周）与统计窗口同步按显示的周数计算；30 天与 7 天区间不受影响。迷你药丸态不显示热力图，不参与计算。
- 布局档位有 12 像素滞回：已处于完整、紧凑或展开弹层的状态，需要明显缩小才会降档。全新进入仍使用严格阈值。滚动隐藏阈值为 8 像素，回到 2 像素以内才重新显示。

## 推理强度

宿主模型菜单提供至少两个可识别的推理等级时，`src/features/effort.js` 绑定原生选项。拖动时预览，松开指针提交一次，取消手势恢复原选项。支持会话模型目录时，点选、拖动松手和方向键直接保存，菜单保持打开。Esc 返回上一级，已保存的选择保留。旧版宿主缺少接口时显示确认提示，回车、空格或点击外部提交，Esc 取消预览。

最高档的画布由 `src/features/effortMatrix.js` 绘制。几何数据按设备像素宽度与像素比复用，同列复用亮色及暗色透明度。入场阶段逐帧计算透明度，稳定后直接使用列缓存。动画以每秒 15 次为上限。失焦、隐藏或关闭动效时停止排帧。恢复前台可用状态后重新启动。

## 会话与原生视口

`chatBinding.js` 按面板、会话 ID 和绑定实例隔离。通过 `sessions.binding(id).session` 取得 running，通过 `uiConversation.binding(binding)` 取得 openTurn 和 `target("chat")`。按 order 逆查最多 48 个键，不遍历整份会话。仅为正在运行的回复订阅 `nodes.source(key)`，只比较状态和末块类型。文本追加留给助手行处理。原生信号缺失时使用作用域内的运行标记和 `paneTail.js`。隐藏、关闭、失联或替换会话后注销旧订阅。新提问尚无对应回复时清除旧尾标。

`chatViewport.js` 核对滚动容器、主消息流和同级 turn spacer，读取外层的 `data-chat-following-tail`。确认由 DSH 管理的视口不写 scrollTop、不增加返回按钮。旧布局才使用插件的跟随动画。滚轮向上、PageUp、Home、ArrowUp 或 Shift+空格可中断后备跟随，独立可滚动控件优先。

`history.js` 忽略思考组内部的嵌套流。多面板仅在能确认唯一活动面板时优化。保留最近两轮与交互内容，默认从 80 行起启用，手动开启为 8 行。流式启动仅撤销未完成的尺寸观察，旧行修改按需重新测量。滚动过快时等待空闲信号。

## 渲染与节拍

`chatSlot.js` 核对 `conversation.chat.node` 中唯一的 `assistant-step`。优先使用 module。旧版只有诊断注册名时结合 chat 语言空间、两个子插槽和同源的 user、turn-tail 判断。组件引用由插件暂时包装，卸载仅还原自己持有的引用。遇到第三方模块、未知归属、歧义或只读对象保留宿主行为。此处使用 DSH 内部对象，升级宿主时须重跑回放。

`streamPacing.js` 仅延缓运行中同一会话、轮次、步骤、分区和块的纯追加后缀。工具切换、修订、中断和结束直接使用原始节点。当宿主更新间隔满足当前节拍且至少 16 毫秒时，长短增量都可复用宿主正在进行的渲染。普通字素在 `streamGraphemes.js` 快速判断，复杂边界由 Intl.Segmenter 处理。代码围栏增量扫描。超过 8,192 和 32,768 个 UTF-16 单元的流式块分别使用至少 34 和 50 毫秒的更新间隔。视口外采用 100 毫秒，长间隔通过定时器等待。135 毫秒检查点只覆盖当时的积压，不保证繁忙线程的实际延迟。

`streamCommits.js` 将布局提交交给 `fadeBridge.js`。每个可见流式子树只建立一个观察器，提交时取走待处理变更。高亮器异步替换等其余变化由观察器补收。超大单次更新直接显示，避免为旧内容重复构造高亮范围。输入区与宿主消息均不插入逐字包装节点。

`themeOrder.js` 订阅模块发布，并监视 head 的直接新增节点。仅移动本插件的样式表，顺序变化后更新 CSSOM 引用。Web 组合入口优先读取带内容摘要的延迟包，桌面协议保留同版本的相邻路径。

### 诊断

查看 `window.__CLAUDE_SUITE_ENGINE__.snapshot()`。以下计数按当前插件实例统计。

| 字段 | 用途 |
|---|---|
| stream.chatBinding | hits、reused、fallback 为定位次数、复用行数与回退次数。runChanges、signals 为运行状态与轮次变化。nodeEvents 含初次读取，nodeChanges 仅计实际触发刷新，watchedNodes 为当前订阅数。 |
| stream.nativeViewportReads | 识别到 DSH 原生视口的快照次数。 |
| streamPacing | bound 表示插槽已接入，live 是活动实例数，direct 表示直接复用宿主更新，releases 为额外分批显示次数。 |
| fadeBridge | commitBatches、observerBatches、bulkBatches 区分提交、异步和大批量处理，observers 为存活观察器数。 |
| themeOrder | source 表示信号来源，repairs、errors 分别统计修正和异常次数。 |

## 桌面窗口和动效

宿主通过包内 dsh.client 和 __ModuleLoader__.load 加载页面模块。继续使用当前可选服务器路由。插件不修改壳文件，不直接调用 collectIndexInjections，不假定存在桌面原生 animator 接口。

desktopClock.js 同时检测文档可见性、窗口焦点和页面生命周期。任一条件关闭时拒绝新帧，撤销已申请的浏览器帧或空闲定时器。已受理的任务可取消，恢复前台后执行仍有效的工作。20 秒无输入时，待办任务每秒最多唤醒 30 帧。输入立即恢复原有调度，没有任务就没有心跳。snapshot().desktop 的 paused、idle、armed 分别表示窗口休眠、输入空闲及当前是否留有原生唤醒。armed 只统计该时钟。

思考区保留宿主 hidden 状态与内部滚动。WAAPI 用顶部为原点的 scaleY 播放 245/285 毫秒的关闭和展开，快速反向时采样当前进度并缩短时长。折叠期间内部文字会短暂缩放，邻近内容由宿主在状态切换时排版。旧版连续高度插值已移除。侧栏菜单按打开、相关滚动、尺寸和主题失效更新锚点。卡片、胶囊和开关合并输入预览，释放时提交最后命中。装饰循环使用 steps 分段限速，六个无限 CSS 动画最短分段均不超过每秒 15 步。静态光晕和阴影保留，颜色、尺寸和阴影改为状态切换。减少动态效果优先。

## 帧与事件

诊断入口 `window.__CLAUDE_SUITE_ENGINE__.snapshot()` 中的 `frameRequests` 按 stream、process、icons、sidebar、switches 累计本次启动后各接口受理的请求数，包含取消的任务。多个请求可共享一帧。`load` 表示当前策略等级（0 常规、1 精简、2 高压），与实测压力 `motion.pressure` 分开。关闭自适应调度时仍保留统一的帧入口、读写顺序和窗口休眠。重新启用后刷新活动会话。

`cse.js` 统一管理帧调度。流水线先读取和测量，再计算和写入，接着处理侧栏及开关，最后处理流式与装饰等混合任务。inputFrames 统计含交互任务的帧。自适应与性能档在这些帧使用高压档的低优先级预算。低优先级任务按入队顺序执行。下表给出低优先级队列的软预算。每帧可用时间取单帧上限与距截止位置的剩余时间两者较小值。回调晚到会压缩预算。同步任务无法中途暂停。

| 模式 | 单帧上限 | 截止位置 | 队首允许延期 |
|---|---:|---:|---:|
| 品质 | 40% | 75% | 2 帧 |
| 自适应，正常 | 35% | 65% | 3 帧 |
| 自适应，中等压力 | 25% | 57% | 4 帧 |
| 自适应，高压力或性能 | 18% | 50% | 5 帧 |
| 关闭 | 关闭低优先级预算 | 无 | 无 |

超过等待阈值时，若当帧尚未执行低优先级任务，允许队首一个任务超预算启动。积压时后续任务可能等待更久。切换档位保留入队时间，下一批按新策略执行。关闭时仍按队列顺序执行。snapshot() 的 lowPolicy 和 lowPending 可查看当前策略及队列数量。

思考角点指示器用经过时间计算轨迹，正常目标每秒 30 次，高压时每秒 15 次。停驻到中心后停止重绘。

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

## 0.4.0 RC2 侧栏

视图选项可连续调整，支持方向键导航和 Esc 返回按钮。紧凑、标准、舒展三档密度与分组、排序和归档范围分别保存。批量选择入口位于菜单底部。

- 「按工作区」保持工作区独立，「工作区树」按主目录路径寻找最近的上级。工作区与会话按 ID 关联，共用主目录的工作区各自保留。归档计数在当前工作区筛选后、应用归档范围和折叠前统计。首次打开使用工作区、最近更新、隐藏已归档和标准密度。旧版的有效分组设置继续使用。恢复默认会展开分组、清除工作区筛选，保留手动排序和置顶顺序。
- 目录编辑交给提供 defaultEnvironmentId 的宿主工作区菜单。可选的 sidebar.workspaces.header.action 扩展点和目录选择器共用添加中状态。没有原生菜单时保留旧入口。
- 会话标题、工作区、会话 ID 和路径先在本地匹配。提供 sessions.searchStream 时，在停输 150 毫秒后请求正文结果。只合并当前可见范围内已有会话的命中，不在本地保存片段。切换查询、归档范围或收起侧栏会取消旧请求。索引构建中最多自动重查三次，无法完整检索时提示用户。

## 宿主视觉锚点核对

按 package.json 列出的 9 个 DSH 候选版，逐版核对 8 个 @deepseek-ai/dsh-client-ui- 开头的包。C、L、V、P、M 分别代表 chat、layout、conversation、primitives、context-menu，D、S、T 代表 dockkit、sidebar、input-trigger。表中的短横线表示在所查源码内未检出。静态命中不能证明运行时节点一定可见，也不能验证完整选择器、CSS 哈希或布局。

在动效工作室的模块健康状态中点击“检查当前页面锚点”。仅抽查 59 个关键选择器（含 `assistant-step`、`data-chat-node-key` 与 9 处 DSH 面板/页面标记），不代表全部宿主 DOM 兼容。检查只在点击时执行，不追加常驻监听。首页、运行中、菜单、插件市场、连接器、审批卡和 Windows 标题栏等场景不一定同时出现。缺少标记时先确认场景，再检查具体选择器。宿主设置窗口可能遮挡或卸载部分节点。

复核方法为将对应包解压至 ROOT/版本/client-ui-包名/package，运行 `npm run check:anchors -- ROOT --check`，比较下表。CI 自动下载这 72 个指定版本的包并核对，差异需人工复核。

| 标记 | 0.2.2-rc.3 | 0.2.2-rc.4 | 0.2.2-rc.5 | 0.3.0-rc.1 | 0.3.0-rc.2 | 0.3.0-rc.3 | 0.3.0-rc.4 | 0.3.0-rc.5 | 0.4.0-rc.2 |
|---|---|---|---|---|---|---|---|---|---|
| `composerHero` | V | V | V | V | V | V | V | V | V |
| `titleGroup` | V | V | V | V | V | V | V | V | V |
| `data-composer-placeholder` | V | V | V | V | V | V | V | V | V |
| `data-composer-card` | VT | VT | VT | VT | VT | VT | VT | VT | VT |
| `data-composer-input` | V | V | V | V | V | V | V | V | V |
| `--dsh-model-anchor` | – | – | – | – | – | – | – | – | – |
| `data-conversation-session` | V | V | V | V | V | V | V | V | V |
| `data-conversation-scroll` | CV | CV | CV | CV | CV | CV | CV | CV | CV |
| `data-conversation-content` | V | V | V | V | V | V | V | V | V |
| `data-chat-flow` | C | C | C | C | C | C | C | C | C |
| `data-chat-turn-spacer` | C | C | C | C | C | C | C | C | C |
| `data-chat-following-tail` | C | C | C | C | C | C | C | C | C |
| `data-chat-flow-kind` | C | C | C | C | C | C | C | C | C |
| `assistant-step` | C | C | C | C | C | C | C | C | C |
| `data-chat-group-part` | C | C | C | C | C | C | C | C | C |
| `data-chat-flow-key` | C | C | C | C | C | C | C | C | C |
| `data-chat-node-key` | C | C | C | C | C | C | C | C | C |
| `data-chat-history` | C | C | C | C | C | C | C | C | C |
| `data-chat-turn` | C | C | C | C | C | C | C | C | C |
| `data-code-block-banner` | CP | CP | CP | P | P | P | P | P | P |
| `data-chat-running` | C | C | C | C | C | C | C | C | C |
| `data-streaming` | C | C | C | C | C | C | C | C | C |
| `data-step-process` | C | C | C | C | C | C | C | C | C |
| `data-step-process-content` | C | C | C | C | C | C | C | C | C |
| `data-step-process-icon` | C | C | C | C | C | C | C | C | C |
| `data-process-activity` | C | C | C | C | C | C | C | C | C |
| `data-turn-process-member` | C | C | C | C | C | C | C | C | C |
| `sidebarCol` | L | L | L | L | L | L | L | L | L |
| `data-sidebar-drawer` | L | L | L | L | L | L | L | L | L |
| `data-sidebar-collapsed` | LS | LS | LS | LS | LS | LS | LS | LS | L |
| `data-dockkit-pane` | D | D | D | D | D | D | D | D | D |
| `data-dockkit-pane-active` | D | D | D | D | D | D | D | D | D |
| `data-rightbar-col` | L | L | L | L | L | L | L | L | L |
| `data-rightbar-collapsed` | L | L | L | L | L | L | L | L | L |
| `data-windows-titlebar` | CLVDS | CLVDS | CLVDS | CLVDS | CLVDS | CLVDS | CLVDS | CLVDS | CLVDS |
| `data-interaction-prompt` | – | – | – | – | – | – | – | – | – |
| `data-permission-prompt` | – | – | – | – | – | – | – | – | – |
| `data-approval-card` | – | – | – | – | – | – | – | – | – |
| `data-approval-key` | V | V | V | V | V | V | V | V | V |
| `data-question-key` | – | – | – | – | – | – | – | – | – |
| `data-plan-review-key` | – | – | – | – | – | – | – | – | – |
| `data-action-card` | – | – | – | – | – | – | – | – | C |
| `data-global-panel` | L | L | L | L | L | L | L | L | L |
| `data-plugin-panel` | – | – | – | – | – | – | – | – | – |
| `data-market-detail` | – | – | – | – | – | – | – | – | – |
| `data-connector-page` | – | – | – | – | – | – | – | – | – |
| `data-custom-server-page` | – | – | – | – | – | – | – | – | – |
| `data-guide-page` | – | – | – | – | – | – | – | – | – |
| `data-desktop-onboarding` | – | – | – | – | – | – | – | – | – |
| `data-conversation-tabs` | V | V | V | V | V | V | V | V | V |
| `data-sidebar-toggle` | S | S | S | S | S | S | S | S | S |
| `data-sidebar-opener` | S | S | S | S | S | S | S | S | S |
| `headerUtilities` | VS | VS | VS | VS | VS | VS | VS | VS | VS |
| `data-chat-motion` | C | C | C | C | C | C | C | C | C |
| `data-dragging` | LVS | LVS | LVS | LV | LV | LV | LV | LV | LV |
| `data-shortcut-modal` | PS | PS | PS | PS | PS | PS | PS | PS | PS |
| `data-trigger-menu` | T | T | T | T | T | T | T | T | T |
| `data-context-menu` | PM | PM | PM | PM | PM | PM | PM | PM | PM |
| `data-anchor-side` | P | P | P | P | P | P | P | P | P |

0.4.0-rc.2 的 data-sidebar-collapsed 仅在 layout 命中，data-action-card 也出现在 chat 包中。新增的 5 个标记在 9 个版本均命中。DockKit 的 TabLayout 和 TabPanel 按选中状态标记面板，SidebarRoot 和 HeaderLeadingControls 提供侧栏开关，输入触发菜单由 MenuView 渲染。插件替换宿主侧栏后，原生开关可能不存在。

旧版未命中的 13 个标记里，有 9 个在 0.3.0-rc.5 的功能专包中核对过。plugin-manager 和 plugin-market 分别提供 data-plugin-panel 和 data-market-detail，user-questions 提供 data-question-key 和 data-plan-review-key，action-cards 提供 data-action-card，connectors 提供 data-connector-page 和 data-custom-server-page，agent-preset 和 settings-account 分别提供 data-guide-page 和 data-desktop-onboarding。

其余 4 个仍需按场景复核。打开模型菜单时检查 --dsh-model-anchor，在交互、权限请求和审批卡出现时分别核对 data-interaction-prompt、data-permission-prompt 和 data-approval-card。0.3.0-rc.5 的 client-ui-approval 在 ApprovalCard.tsx 中使用 data-approval-key，不能据此确认 data-approval-card。仅为检查界面时无需批准请求。

## 样式性能注意

1.1.0 将流式末段的渐隐判断移到助手提交与 DOM 结构变化处理。持续追加纯文本时不检查后代。移除了根节点通过 `:has()` 查找深色 body 的两条规则。高亮颜色规则随主题安装，独立运行才创建临时样式表。侧栏滚动边缘在 ResizeObserver 交付时读尺寸，先读完再写属性。

| 位置 | 场景 | 求值范围 | 结论 |
|---|---|---|---|
| `stream.css`、`fadeBridge.js` | 流式最后一段的尾部渐隐 | 只检查当前尾段 | 遇到代码、公式、链接或可交互组件时取消渐隐 |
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

## 长回复中的段落

`streamParagraphs.js` 使用现有流式观察器的结构变更，仅在 Markdown 容器插入下一块后观察前一个段落。高度由 ResizeObserver 异步提供。达到 128 px 的段落使用实测尺寸和 content-visibility 自动跳过离屏渲染。末段、图片、链接、公式等保留正常布局。浏览器不支持带单位的 attr() 或没有 ResizeObserver 时保留原布局。节点移除、退回末段、停止、切会话或卸载会撤销相应标记。这项临时优化与长对话历史行的测量相互独立。
