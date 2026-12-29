# 文字动效研究与实现决定

当前版本只对插件自己的首页标题使用 GSAP SplitText，入场结束后恢复文本。流式正文沿用 DSH 原生渲染，视口跟随由宿主处理。当前行为见第 8、9 节与[运行机制](RUNTIME.md)，体积上限见[构建说明](BUILD.md)。

以下第 0 至 7 节保留 2026-12-23 起的技术选型记录。早期试验的依赖、参数、预算和滚动逻辑仅供历史对照。

## 0. 初始设计

我们的文字不是普通页面里的 ` <h1>`：它是宿主 React 拥有、正在流式更新、可被选择复制的对话文本。把 GSAP SplitText 或 Splitting.js 的“拆成 span”直接搬来会改写 React 的 DOM、破坏选区、读屏和增量协调。因此流式正文**不拆 DOM，也不在热路径引入库**：我们先落了三项内部升级——(1) 标点节拍；(2) 多字素输入按字素依次着墨；(3) 首页占位提示的一趟主题色微光。**后续修改**：把 GSAP 3.15.1 + SplitText 3.15.1 真正用在套件自己的 hero 标题（延迟块，见 §6）。

## 1. 八个库对照表

| # | 仓库 | 星标（当日） | 许可 | 文字动效相关入口 | 最有价值的一条原则 |
|---|---|---:|---|---|---|
| 1 | [greensock/GSAP](https://github.com/greensock/GSAP) | 32,836 | GSAP 标准许可（免费含插件） | SplitText, ScrambleTextPlugin, TextPlugin | `autoSplit` + `onSplit` 可重测、可清理；`aria:"auto"` 与 `mask` 兼得 |
| 2 | [DavidHDev/react-bits](https://github.com/DavidHDev/react-bits) | 54,862 | MIT + Commons Clause | BlurText, ShinyText, SplitText, TextType, CountUp, ScrambledText, DecryptedText | 3 段 keyframe 的 blur→sharp、按列计数的数字、`Intl.Segmenter` 字素 |
| 3 | [magicuidesign/magicui](https://github.com/magicuidesign/magicui) | 24,431 | MIT | TextAnimate, NumberTicker, TextReveal, MorphingText, TypingAnimation, KineticText | 粒度/延迟按段选择；`accessible` 将视觉分段 aria-hidden，原文单独给读屏 |
| 4 | [ibelick/motion-primitives](https://github.com/ibelick/motion-primitives) | 7,313 | MIT | TextEffect, TextLoop, TextMorph, TextRoll, TextScramble, TextShimmer, TextShimmerWave | per-char / per-word / per-line 的 stagger 默认值；`sr-only` 原文 + 逐字 aria-hidden |
| 5 | [imskyleen/animate-ui](https://github.com/imskyleen/animate-ui) | 5,497 | MIT + Commons Clause | SplittingText, TypingText, ShimmeringText, CountingNumber, RollingText, MorphingText | 用 `Intl.Segmenter` 的 `splitGraphemes`；`useIsInView` + 页面可见性 + `useShouldReduceMotion` 统一停走 |
| 6 | [nolly-studio/cult-ui](https://github.com/nolly-studio/cult-ui) | 8,184 | MIT | Typewriter, TextAnimate, TypeAnimate | 用一条缓动曲线驱动“已显示字数”，比一堆定时器便宜；cursor 用 4 关键帧闪烁 |
| 7 | [shshaw/Splitting](https://github.com/shshaw/Splitting) | 1,790 | MIT | Splitting.js | 拆分一次后，所有 choreography 交给 CSS 变量（`--char-index`、`--char-percent`、`--distance`） |
| 8 | [mattboldt/typed.js](https://github.com/mattboldt/typed.js) | 16,310 | GPL（仅阅读） | Typed | `typeSpeed` / `backSpeed` / `backDelay` / `smartBackspace` 是节奏参数，不是装饰参数 |

## 2. 逐库的源码观察

### 2.1 GSAP — SplitText 是“可逆的测量”

- `SplitText.create(target, {type:"lines,words,chars", mask:"lines", autoSplit:true, onSplit(self){...}})`：`onSplit` 返回的 tween 会在 re-split 时被自动清理并续上。字体载入、窗口 resize → 重新切行/分词，避免整段动画错位。([SplitText 文档](https://gsap.com/docs/v3/Plugins/SplitText/))
- 可访问：`aria:"auto"`（默认）给拆分后的元素加 `aria-label`，子片 `aria-hidden`。`deepSlice` 让跨行的 `<strong>` 等嵌套元素按行切，不撑高行框；`smartWrap` 给 char-only 拆分补 nowrap 的词。
- `mask` 用外层 clipping wrapper 做从下往上的揭示；`tag`, `propIndex`, `charsClass:"++"` 让 CSS 直接按 `--char` 做逐字偏移。
- ScrambleText 是“最终文字不变，中间随机取样”，TextPlugin 是按 delimiter 逐字符替换 `textContent`。二者适合短标题/状态，**不适合**我们不可改写的宿主正文。
- 核心启发：**重新测量/重新起跑是一等公民，a11y 不能后补**。我们现有的 `syncRoot`/`reconcile` 正在做同等的增量维护；本轮没有理由引入 100+ KB 的 SplitText。

### 2.2 React Bits — 细节最完整的 keyframe 组

- `BlurText` 把每个词/字的动画写成 `from → 2 个中间 step → to`，`times:[0,.6,1]`，`filter: blur(→0)` 与 y/scale 同起同落；还有 `staggerFrom: start|end|center|random`、`prefers-reduced-motion` 回退和一份 SR-only 全文。
- `CountUp` 把数字拆成固定位宽的数字列：按位处理进位（`turns = 3 - rank`）、负号只在出现时进入或离开、小数位补齐、千分位跟列走；`fade` 走 `cubic-bezier(.33,1,.68,1)`，`spring` 不是线性插值。我们的 `numbers.js` 已有“按位、只动变化位、进位按步长滞后”的同构实现；本轮无需换血。
- `TextType` 用 `Intl.Segmenter` 切字素，按 `typeEffect` 给每字 `fade(360ms)` / `blur(520ms)` / `rise(480ms)` 三种入场；有 `variableSpeed`、`startOnView` 和“邻键误打”的 `mistakes`。
- `ShinyText` 不是“固定白字盖一层”，而是按文本长度调 `--spread`，对 base / shine 颜色做 gamma 混合并逐帧写背景位置；`pauseOnHover`、`trigger:view|hover|loop`、`yoyo` 让它能安静地存在。`ScrambledText` 的 pointer proximity 用 `(1 - (d/r)^2)^2` 衰减。
- 可复用的判断：**颜色要由 theme token 派生**（它不是硬编码 #fff），**动效要有驻停**，而不是永远循环。

### 2.3 Magic UI — 粒度、可访问性、数字

- `TextAnimate`：`by: text|word|character|line`，`animation` 预设包括 fadeIn / blurIn / blurInUp / slideUp / scaleUp 等；`accessible` 选项用 `sr-only` 保留原文。默认 stagger `.06/.05/.03/.06`。
- `NumberTicker`：`useMotionValue` + `useSpring({stiffness:100,damping:60})` 写回 `textContent`，`tabular-nums` 防抖，`useInView({once:true})` 才起跑。
- `TextReveal`：`useScroll` → 每个单词独立的 opacity range（阅读进度），用于滚动叙事而不是对话正文。
- `MorphingText`：两层文本各用一个 span；`fraction` 越大当前字越清晰，`blur = min(8/fraction - 8, 100)`、`opacity = fraction^0.4`；1.5 s 变形 + 0.5 s 冷却。
- `HyperText`：`progress = step/steps`，`progress * text.length > i` 才把原文显露，否则随机字符。
- `KineticText`：`:has(+ span:hover)` 让相邻 1–2 个字变成中等字重，模拟“拨动”的二阶效果，全部用 CSS 完成。

### 2.4 Motion Primitives — 标准化参数

- `text-effect`：per char `.03` / word `.05` / line `.1` 的默认 stagger；blur 预设 `filter: blur(12px)`；`container` 统一 staggerChildren，`exit` 反向。
- `text-roll`：每字两个 `absolute` 副本，`rotateX(0)→90` 和 `90→0`，`getEnterDelay: i*0.1`；`sr-only` 放原文。
- `text-morph`：以「小写字符 + 出现序号」为 key 重排，`layoutId` 复用 nodes，spring `{stiffness:280,damping:18,mass:.3}`。
- `text-shimmer`：`background-position: 100% → 0%`，`—spread = 文本长度 × spread`，`background-clip:text`。
- `text-shimmer-wave`：每字 `delay = i * duration / spread / children.length`，同时动 z/x/y、scale、rotateY 与颜色——**必须逐字 DOM**，我们不适用。

### 2.5 Animate UI — 严谨的 gating 与字素处理

- `SplittingText` 默认 stagger：chars `.05` / words `.2` / lines `.3`；`useIsInView` 的 `inViewOnce`；`usePageVisible` + `useShouldReduceMotion` 控制 `playing`；`ReducedMotionConfig` 是整组的重挂载。
- `TypingText` 把状态压成 `{index,count,phase}` 四相打字机；用 `textContent` 写入，`useLayoutEffect` 的 reduced 分支直接写最后全文。
- `ShimmeringText` 按字素染色 (可选 wave)；**并带 `sr-only` 原文本**。
- `CountingNumber`：`animate(value, target, {type:"spring", ...})` + `useMotionValueEvent` 写 `textContent`，支持 `decimalPlaces`、`thousandSeparator`、`padStart` 和 `VISUALLY_HIDDEN` 的准确终值。
- `RollingText`/`MorphingText`：和 Motion Primitives 类似的 3D 翻字/同形复用；`measureAdvances` 让替换字时宽度不抖。
- 它的 `splitGraphemes` 与我们用 `Intl.Segmenter` 的原因是同一个：不能把 ZWJ emoji / 组合标记切成两半。

### 2.6 Cult UI — 用“计数动画”代替定时器

- `Typewriter` 用 `animate(count, len, {duration:1, ease:[.42,0,.58,1]})`，`useTransform` 取 `Math.round(latest)` 后 `baseText.slice(0, latest)`；动画完再挂轮换，不会为每个字建 `setTimeout`。
- 轮换段 `animate(count, 60, {duration:1, repeat:Infinity, repeatType:"reverse", repeatDelay:1})`，到 0 时换词；光标是 `opacity:[0,0,1,1], times:[0,.5,.5,1]` 的 1 s 方波。
- `TextAnimate` 的 8 种 preset 都是 3-4 条起落（include `duration`, `staggerChildren`, `delayChildren`）。
- 启发：**如果统一用一条“已显示多少字”的缓动时间轴，就能很便宜地保持韵律**。我们的流式文本不是主动打字，内容由宿主决定；把它类比成“已显示窗口”时，节拍器需要由字符决定，而不是由 JS 定时器决定。

### 2.7 Splitting.js — CSS 变量的编排思路

- 拆分后给每个 char/word/line 写 `--char-index`/`--word-index`/`--line-index` 与 `-total`，再由 CSS 算出 `--char-percent`、`--char-center`、`--char-offset`、`--distance` 等。
- 例子：`--distance: calc(var(--char-offset)^2 / var(--char-center))` 可直接做 center-out 的波；`@media (prefers-reduced-motion)` 由使用方负责。
- 我们因为没有所有权去拆 DOM，把同类思想放在 **32 个 CSS Custom Highlight 桶**里：每个桶不认“第几个字”，只认归一化进度；只有读屏原文从未分割。

### 2.8 typed.js — 打字节奏参数是“语义”

- 默认：`typeSpeed:0`, `startDelay:0`, `backSpeed:0`, `backDelay:700`, `smartBackspace:true`, `loop:false`, `showCursor:true`, `cursorChar:"|"`, `autoInsertCss:true`。
- `smartBackspace` 只退掉与上一条不同的后缀；`fadeOut` 可替代删除；`shuffle`、`loopCount`、`contentType`；有 `onBegin/onComplete/onStringTyped/...` 回调。
- 没找到其文档/源码里的 `prefers-reduced-motion` 或 aria 处理（截至这次读的 main）。**我们抄的是“停顿也是节奏的一部分”这个想法，不抄 GPL 代码，也不接受它缺的 a11y**。

## 3. 早期实现

### 3.1 流式揭示：标点节拍 `revealBeat`

`src/engine/streamFade.js` 新增 `revealBeat(text)`：按一个 reveal unit 的结尾（跳过尾随的引号/括号）给下一 unit 的 `spacing` 增加一个分数：

| 类 | 标点 | 追加 | 含义 |
|---|---|---:|---|
| 句 | `。！？.!?` | 1.2 × spacing | 句子读完，停一口气 |
| 中 | `；;…—` | 0.9 × spacing | 分号/破折号 |
| 小 | `，,、：:` | 0.55 × spacing | 停顿半个气口 |
| 行 | 纯换行/空白结束 | 1.2 × spacing | 段落切换 |

调度循环用 `cursor += spacing * (1 + revealBeat(unitText))` 并记录真实 `lastBorn`；因此：

- 节拍跟着 `speed` 缩放（spacing 已除 speed）；
- 波跑太远时仍按原来的比例 compression 压缩，不突破 `FADE_CATCHUP_MS` 的窗口；
- 不影响用 `graphemesIn` 的 grapheme 边界、不影响 word 合并保护、不改 `fadeOpacity` 曲线；
- 普通无标点文本的 `revealBeat=0`，调度与原来等价。

### 3.2 输入墨迹：多字素插入按字素依次着墨

`src/engine/inputInk.js`：

- 原先每次 `insertText` 不管 1 字还是 16 字，都建一个 range，同一帧进入 `cs-typed-0`（58%）→ 45 ms → 78% → 93% → 100%。IME 提交、自动补全接受、一次性插入一片字时，整块同时亮。
- 现在 `add` 用 `graphemesIn` 把 `text` 切成字素；每个字素 `born = now + i * max(6, step*0.38)`，`stage = floor((time-born)/step)`；`tick` 对尚未到 `born` 的项只算下一次 deadline，不提前入桶。
- 逐字素不是逐 code unit：`👨‍👩‍👧` 仍是一个 cluster（新测试断言 [0,1]、[1,9]、[9,10] 三段跨度）。
- 同一 wake 定时器；最多 32 个 in-flight 项，每桶仍最多 8 个 range；沿用 `clear()` 和 stale-text 检查，无额外定时器泄漏。
- 单字输入（正常键入）的路径等价原样；原来的 3 级 ink ramp `cs-typed-0..2` 未变。

### 3.3 首页 placeholder：一趟 7 秒节律的主题色 sheen

`src/css/motion.css` 末尾增加（仅在 `prefers-reduced-motion:no-preference`、`forced-colors:none`、`background-clip:text` 支持、`data-cs-motion=on`、stream 模块未关、未暂停、CSE 非 quiet/off 时）：

- `[class*="_composerHero"] [data-composer-placeholder]` 的 `background-image: linear-gradient(90deg, caption 0 44%, secondary 50%, caption 56% 100%)`；`background-size: 260% 100%`；
- 7 s 循环的前 66% 停在 `background-position:100%`，后 34% 从 100% → 0：**一次窄光带从左扫过，随后长时间静止**。不是常驻加载 spinner 的持续闪烁。
- `background-clip:text` + `color:transparent` 只重画字形；文本节点、布局、行数、placeholder slot 都没动。不支持 text-clip 的浏览器保持宿主 caption 颜色。
- 仅 hero placeholder（active 的单行 ellipsis 不套用），避免把省略号点变成不可见/错位；用 stream 开关统一关闭所有文字动效。

### 3.4 没有采纳的

- 把 GSAP / Motion 引入流式正文或入口：热路径必须还是 32 桶 Highlight；GSAP 只按 §6 的确认范围进延迟块。
- 拆 DOM 为 chars/words/line 的 span（SplitText、Splitting、React Bits）：会撞宿主 React 协调、改写 contenteditable、损坏选区/复制与读屏。
- 全屏字字 blur/skew/3D roll、scroll-reveal：对静态对话正文是噪声；`::highlight` 也不允许 filter/transform。
- 带指针 proximity 的 scramble / text pressure（React Bits/ScrambledText）：我们没有交互授权去监听 pointer；现有 DSH 工作区以阅读为主。
- 永远运行的 shimmer：会让 100% 时间的组件都动，抢走流式文字的注意力；这里只保留一次 slow pass。

## 4. 历史对照验证与预算影响

第 4 至 6 节中的体积和测试数字记录当时的实验。当前限额见[构建预算](BUILD.md)，发布基线见[测试说明](TESTS.md)。

- 新增 3 项回归测试（stream-fade 的 `revealBeat` + 集成，cse 的 multi-grapheme ink stagger，continuous-experience 的 placeholder gating；另更新预算注释）。
- stream family（streamFade+streamGraphemes+createStreamIndex）20,565 → 20,954 B（上限 20,600 → 21,400，理由见测试注释）。
- 入口 686,924 → 688,174 B；gzip 227,544 → 约 228,030（上限 228,000 → 230,000）；lazy 不变 172,021 B；合计 860,195 / 925,000。
- 这几个限额是在本次文字动效上**主动上调并记录**的；其余模块上限没动。

## 5. 参考链接

- GSAP SplitText: https://gsap.com/docs/v3/Plugins/SplitText/ ; ScrambleText: https://gsap.com/docs/v3/Plugins/ScrambleTextPlugin/ ; Text: https://gsap.com/docs/v3/Plugins/TextPlugin/
- React Bits: https://github.com/DavidHDev/react-bits（`src/content/TextAnimations/*`）
- Magic UI: https://github.com/magicuidesign/magicui（`apps/www/registry/magicui/*`）
- Motion Primitives: https://github.com/ibelick/motion-primitives（`components/core/text-*.tsx`）
- Animate UI: https://github.com/imskyleen/animate-ui（`packages/react/src/primitives/texts/*`）
- Cult UI: https://github.com/nolly-studio/cult-ui（`apps/www/registry/default/ui/typewriter.tsx`, `text-animate.tsx`）
- Splitting.js: https://github.com/shshaw/Splitting（`dist/splitting.css`, `src/plugins/chars.js`）
- typed.js: https://github.com/mattboldt/typed.js（`src/defaults.js`）

以上入口均为读取时 `main`/`master` 分支。只做了学习与原则转译，没有拷贝任何源码；相关项目的商标与版权归其各自作者。


## 6. 首页标题初版实验（GSAP 3.15.1 和 SplitText）

- 依赖：`devDependencies.gsap = "3.15.1"`（精确），`package-lock.json` 同步锁定；esbuild 将它打进 **`lib/client.lazy.js`**，入口 `lib/client.js` 不含 `SplitText.create`（有测试断言）。
- 模块：`src/features/heroTitleMotion.js`，由 `src/lazy.js` 的冻结对象导出 `initHeroTitleMotion`。`src/features/greetings.js` 用 `ensureLazy()` 取它，只对套件自己写的 `titleGroup > span` 生效，**绝不碰流式正文**。
- 用法：`SplitText.create(target, { type:"lines,words,chars", tag:"span", mask:"lines", aria:"auto", autoSplit:true, onSplit(self){ return gsap.fromTo(self.chars, {yPercent:118,opacity:0}, {yPercent:0,opacity:1,duration:.62/speed,stagger:.018/speed,ease:"power3.out",clearProps:"transform,opacity"}) } })`。`autoSplit` 负责字体载入/宽度变化时重新切行，`onSplit` 返回的 tween 在 re-split 时自动清理并续接，`mask:"lines"` 提供裁剪揭示，`aria:"auto"` 用原始整句做 aria-label（逐字 span 为 aria-hidden）。
- 生命周期：加载期间根节点 `data-cs-title-pending` 压住旧 CSS 入场，防抢跑；成功挂上 `data-cs-title-motion="on"` 并给 titleGroup/_headline 设 inline `animation:none`。读、写 greeting 前先 `revert(b)`；宿主在外部改写文本时只 `split.kill()`（绝不 revert 旧句）；`studio.blocked("home")` 为真时不拆并 revert，门重开由 `studio.subscribe` 的 `sync` 再挂；`dispose()` 还原并退订。`ensureLazy()` 失败则移除 pending，原来的 CSS 入场照常。
- 样式：`shell.css` 给 `.cs-title-line/.cs-title-word/.cs-title-char` 设 display 与 line-mask 的上下 bleed（`padding .08/.16em + 等量负 margin`），不改变行框高度。
- 预算：lazy 172,021 → 251,772 B（GSAP core+CSSPlugin+SplitText+controller 等 +79,751）；合计 860,195 → 940,774 B，上限 925,000 → **970,000**。入口 688,174 → 689,002 B（greetings 接线）、gzip 228,276 < 230,000（不再往上调 gzip）。
- 许可证：GSAP 是 GreenSock Standard “no charge” license（不是 MIT）；已写入 NOTICE，只随延迟块分发，需按该许可遵守。`motion` 已在之前的 devDependencies 中，不另加。
- 没有把这些搬进来：BlurText 的 3 段 blur/sharpen、TextType 的可变速度与误打字、Scramble、CountUp/NumberTicker 的 spring、TextRoll 3D 等——本轮的真实依赖只覆盖“hero 标题逐字入场 + 重切 + mask + aria”，不是把 8 个库所有效果都装上。

## 7. 后续追加：流式槽位节拍（`streamPacing`）与阅读保护（`travelBudget`）

- **1.0.6 节拍计算**。`src/engine/streamTiming.js` 提供 advance 和 scanFence。追加文本从上次扫描末尾继续查找换行，同时保留未完成行的起点，以便识别跨数据块的结束围栏。宿主修正已有文本时重新初始化状态。字符淡入和跟随弹簧参数保持不变。
- **`src/engine/streamPacing.js`（`assistant-step` 槽位契约）**：包装宿主 `conversation.chat.node` 插槽中的唯一 `assistant-step` 组件（校验注册方为 `dsh-client-ui-chat` 或 `dsh-client-ui-conversation`），仅对运行中且严格前缀增长的文本/思考后缀做帧级字素节拍释放（`Intl.Segmenter`）。遇到非前缀改写、终态、围栏代码块（`scanFence`）或积压超过 2048 字符时立即整批放行；行节点通过 `[data-chat-node-key]` 绑定并在离屏时降频到 100 ms，停用或隐藏标签页时同步清空并恢复原组件引用。
- **`src/engine/followMotion.js`（`travelBudget` 与 `listenForReading`）**：`travelBudget(distance, viewport, elapsed, previousRate)` 根据视口高度限定巡航速率并按匀减速公式预留刹车距离，防止突发长文本把跟随滚动弹过头；`listenForReading()` 在捕获阶段监听向上滚轮及 `ArrowUp`/`PageUp`/`Home` 键，先跳过内部仍有滚动余量的嵌套面板，再于浏览器首帧滚动前立即让出控制权。

## 8. 宿主渲染路径

在 DSH 助手行提交时合并 DOM 变化。宿主继续解析 Markdown、更新工具与处理中断。代码和长回复按时间预算合批，普通中文只检查边界，组合字素按完整上下文切分。高负载时优先呈现内容。直接复用的提交和分批显示次数可在运行时诊断中区分，详见[运行说明](RUNTIME.md)。第 4、6 节的历史体积与实验只反映当时的构建。

## 9. 当前运行策略

早期章节保留设计沿革。当前版本的输入占位符使用静态渐变和低频透明度变化，不再逐帧移动背景。首页标题使用独立打包的 GSAP，只为一次入场拆字。结束、离开首页、失焦和卸载时释放拆字节点并停止该实例的 ticker，聊天时加载字体不会触发标题重排。思考内容由宿主决定显隐，动效只改变纵向缩放。高亮尾段等待下一次绘制时可短暂休眠，新文本优先。实际策略与诊断字段见 [运行机制](RUNTIME.md)。
