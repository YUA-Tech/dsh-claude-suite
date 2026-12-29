export default function initDetails(cseModule, selectorsModule, streamModule) {
  const { MUTATION_CHILD } = cseModule,
    { STREAM_PHASE_ATTR } = streamModule,
    {
      CHAT_FLOW_SELECTOR,
      HERO_SELECTOR,
      HOME_STRUCTURE,
      RESPONSE_SELECTOR,
      TAIL_ATTR,
      createSvgEl,
      isComposing,
      liveUiElement,
      liveUiFirst,
    } = selectorsModule,
    iconAttributes = Object.freeze({
      viewBox: "0 0 16 16",
      width: 14,
      height: 14,
      fill: "none",
      stroke: "currentColor",
      "stroke-width": 1.35,
      "stroke-linecap": "round",
      "stroke-linejoin": "round",
      "shape-rendering": "geometricPrecision",
      "aria-hidden": "true",
      focusable: "false",
    }),
    promptGroups = Object.freeze([
      {
        id: "code",
        label: "写代码",
        icon: [
          [
            "path",
            {
              d: "M5.5 4.5 2 8l3.5 3.5M10.5 4.5 14 8l-3.5 3.5",
            },
          ],
        ],
        prompts: [
          "帮我实现一个命令行小工具：先问清需求，再动手",
          "给当前项目加一个新功能，我来描述需求",
          "为这个函数补上单元测试，并跑一遍确认通过",
          "把这段脚本整理成可复用的模块，保持行为不变",
        ],
      },
      {
        id: "learn",
        label: "学点东西",
        icon: [
          [
            "path",
            {
              d: "M2.5 3.5h4A1.5 1.5 0 0 1 8 5v7.5a1.5 1.5 0 0 0-1.5-1.5h-4zM13.5 3.5h-4A1.5 1.5 0 0 0 8 5v7.5a1.5 1.5 0 0 1 1.5-1.5h4z",
            },
          ],
        ],
        prompts: [
          "用一个小例子讲清楚异步和并发的区别",
          "带我读一遍这个项目的目录结构，说说各部分的职责",
          "解释这个正则表达式，并给出三个测试用例",
          "我想学 Git 的分支模型，先从最常见的几个误区讲起",
        ],
      },
      {
        id: "debug",
        label: "排查问题",
        icon: [
          [
            "path",
            {
              d: "M6 5.5a2 2 0 0 1 4 0M5 7.5h6V10a3 3 0 0 1-6 0zM3 8.5h2M11 8.5h2M3.5 12l1.8-1.2M12.5 12l-1.8-1.2M8 7.5V13",
            },
          ],
        ],
        prompts: [
          "运行测试并分析失败原因，先别改代码",
          "帮我定位这个报错的根因，并给出最小复现",
          "这个接口偶尔超时，列出排查步骤并逐项验证",
          "检查最近一次提交有没有引入回归",
        ],
      },
      {
        id: "refactor",
        label: "整理重构",
        icon: [
          [
            "path",
            {
              d: "M3 5.5h8.5M9.5 3.5l2 2-2 2M13 10.5H4.5M6.5 8.5l-2 2 2 2",
            },
          ],
        ],
        prompts: [
          "找出项目里重复最多的代码，先给方案再动手",
          "把这个文件拆成更小的模块，行为保持不变",
          "统一项目的错误处理方式，先列出现状",
          "清理未使用的依赖和死代码",
        ],
      },
      {
        id: "read",
        label: "读懂项目",
        icon: [
          [
            "path",
            {
              d: "M2 4.5a1 1 0 0 1 1-1h3L7.5 5H13a1 1 0 0 1 1 1v5.5a1 1 0 0 1-1 1H3a1 1 0 0 1-1-1z",
            },
          ],
        ],
        prompts: [
          "总览这个仓库：技术栈、入口、关键模块和构建方式",
          "梳理从请求进来到响应返回的完整调用链",
          "整理这个项目的配置项和环境变量",
          "为新同事写一份上手文档",
        ],
      },
      {
        id: "pick",
        label: "随便来点",
        icon: [
          [
            "path",
            {
              d: "M8 2.5v3M8 10.5v3M2.5 8h3M10.5 8h3M4.4 4.4l1.9 1.9M9.7 9.7l1.9 1.9M11.6 4.4 9.7 6.3M6.3 9.7l-1.9 1.9",
            },
          ],
        ],
        prompts: null,
      },
    ]),
    promptPool = Object.freeze(promptGroups.filter((X) => X.prompts).flatMap((X) => X.prompts)),
    scrollPattern = /^(?:auto|scroll|clip|hidden)$/;
  function installClaudeDetails({
    locale: chipLocale,
    env,
    cse,
    domBus,
    prefsStore,
    usageStore,
    stream = null,
    spatial = null,
    cssCompute,
  }) {
    const doc = env.document;
    if (typeof env.MutationObserver != "function" || !doc?.body) return;
    const english = [
      [
        "Code",
        "Help me build a small CLI tool. Ask about the requirements first.",
        "Help me add a feature to this project. I’ll describe it.",
        "Write and run unit tests for this function.",
        "Refactor this script into a reusable module without changing its behavior.",
      ],
      [
        "Learn",
        "Explain async work and concurrency with a small example.",
        "Walk me through this project’s folders and what each one does.",
        "Explain this regular expression and give three test cases.",
        "Teach me Git branching, starting with common mistakes.",
      ],
      [
        "Debug",
        "Run the tests and explain the failures before editing code.",
        "Find the root cause of this error and give a minimal reproduction.",
        "This endpoint sometimes times out. List and test possible causes.",
        "Check the last commit for regressions.",
      ],
      [
        "Refactor",
        "Find repeated code in this project and propose a plan first.",
        "Split this file into smaller modules while keeping its behavior.",
        "Review existing error handling before proposing a consistent approach.",
        "Remove unused dependencies and dead code.",
      ],
      [
        "Explore",
        "Summarize the stack, entry points, key modules and build steps.",
        "Trace a request through to its response.",
        "Document configuration options and environment variables.",
        "Write an onboarding guide for a new contributor.",
      ],
      ["Surprise me"],
    ];
    const chinese = () =>
      /^zh/i.test(doc.documentElement.lang || env.navigator?.language || "zh");
    const v = env.getComputedStyle || globalThis.getComputedStyle;
    let r = null,
      z = null,
      Y = null,
      H = null,
      K = 0,
      b = 0,
      u = null;
    const t = new Map(),
      o = new Map(),
      y = spatial
        ? spatial.registerRegion("home-prompts", () =>
            z?.isConnected
              ? cse.geometry?.rect
                ? cse.geometry.rect(z)
                : z.getBoundingClientRect()
              : null,
          )
        : () => {};
    function x() {
      for (const [se, ke] of t)
        se.getAttribute(TAIL_ATTR) === ke && se.removeAttribute(TAIL_ATTR);
      t.clear();
      for (const [se, ke] of o)
        se.getAttribute(STREAM_PHASE_ATTR) === ke &&
          se.removeAttribute(STREAM_PHASE_ATTR);
      o.clear();
    }
    const L = () => {
      const se = r?.closest(HERO_SELECTOR);
      return se?.isConnected && liveUiElement(se)
        ? liveUiFirst(
            se,
            "[data-composer-card] [data-composer-input], [data-composer-input]",
          )
        : null;
    };
    function l(se) {
      const ke = L();
      if (
        !ke ||
        ke.disabled ||
        ke.readOnly ||
        ke.getAttribute("aria-disabled") === "true" ||
        String(
          typeof ke.value == "string" ? ke.value : ke.textContent || "",
        ).trim()
      )
        return !1;
      ke.focus({
        preventScroll: !0,
      });
      const nativeInputActions = usageStore.nativeInputActions;
      if (
        nativeInputActions.size === 1 &&
        Array.from(doc.querySelectorAll("[data-composer-input]")).filter(
          (i) => liveUiElement(i) && i.getClientRects().length,
        ).length === 1
      ) {
        const [i] = nativeInputActions;
        try {
          return i.insertText(se, i.captureInsertion()) === !0;
        } catch {
          return !1;
        }
      }
      try {
        if (ke.isContentEditable) {
          if (
            ke.dataset.lexicalEditor === "true" &&
            typeof DataTransfer == "function" &&
            typeof ClipboardEvent == "function"
          ) {
            const C = new DataTransfer();
            if (
              (C.setData("text/plain", se),
              !ke.dispatchEvent(
                new ClipboardEvent("paste", {
                  clipboardData: C,
                  bubbles: !0,
                  cancelable: !0,
                }),
              ))
            )
              return !0;
          }
          if (ke.dataset.lexicalEditor === "true") return !1;
          const selection = env.getSelection?.();
          if (selection) {
            const range = doc.createRange();
            (range.selectNodeContents(ke), selection.removeAllRanges(), selection.addRange(range));
          }
          return (
            doc.execCommand?.("insertText", !1, se) ||
              ((ke.textContent = se),
              ke.dispatchEvent(
                new InputEvent("input", {
                  bubbles: !0,
                  inputType: "insertText",
                  data: se,
                }),
              )),
            !0
          );
        }
        if (typeof ke.value == "string") {
          const ownPropertyDescriptor = Object.getOwnPropertyDescriptor(
            Object.getPrototypeOf(ke),
            "value",
          );
          return (
            ownPropertyDescriptor?.set ? ownPropertyDescriptor.set.call(ke, se) : (ke.value = se),
            ke.dispatchEvent(
              new Event("input", {
                bubbles: !0,
              }),
            ),
            typeof ke.setSelectionRange == "function" &&
              ke.setSelectionRange(se.length, se.length),
            !0
          );
        }
      } catch {}
      return !1;
    }
    function c() {
      (Y?.remove(), (Y = null));
    }
    let clips, observer;
    function readSpace() {
      if (!z || !r?.isConnected) return;
      if (!clips) {
        clips = [];
        for (let p = r.parentElement; p && p !== doc.body; p = p.parentElement)
          if (scrollPattern.test(v(p).overflowY)) clips.push(p);
      }
      const box = cse.geometry.rect(r);
      let top = 0, bottom = env.innerHeight;
      for (const p of clips) {
        const edge = cse.geometry.rect(p).top + p.clientTop;
        top = Math.max(top, edge);
        bottom = Math.min(bottom, edge + p.clientHeight);
      }
      const below = bottom - box.bottom - 18, above = box.top - top - 18;
      const up = below < 52 && above > below;
      return [z, up ? "above" : "below", Math.max(0, up ? above : below) + "px"];
    }
    function applySpace(next) {
      b = 0;
      if (!next || next[0] !== z) return;
      cse.style.attribute(z, "data-side", next[1]);
      cse.style.property(z, "--csu-panel-space", next[2]);
    }
    function A(source) {
      if (z && !b && (!source || source === doc || source.contains?.(r)))
        b = cse.schedulePipeline(readSpace, null, applySpace);
    }
    const R = () => { clips = null; A(); },
      Z = event => A(event.target),
      offTheme = cssCompute?.onInvalidate?.(R),
      offActivity = cse.onActivity?.(paused => { if (!paused) R(); });
    function observeAnchor() {
      if (env.ResizeObserver) {
        observer = new env.ResizeObserver(R);
        observer.observe(r);
      }
      R();
    }
    function fe(se = !1, ke = !0) {
      observer?.disconnect();
      observer = clips = null;
      const Oe = H,
        i = z;
      if (((z = null), (H = null), b && (cse.cancel(b), (b = 0)), i))
        if (
          (env.removeEventListener("resize", R),
          u ? (u(), (u = null)) : doc.removeEventListener("scroll", Z, !0),
          c(),
          ke && typeof i.getAnimations == "function")
        ) {
          const C = v(i);
          (i.style.setProperty("--csu-panel-opacity", C.opacity),
            i.style.setProperty("--csu-panel-start", C.translate),
            i.removeAttribute("id"),
            i.setAttribute("aria-hidden", "true"),
            (i.inert = !0),
            i.setAttribute("data-csu-closing", ""));
          const F = i
            .getAnimations()
            .find((O) => O.animationName === "csu-panel-out");
          if (F && (F.effect?.getComputedTiming?.().activeDuration || 0) > 0) {
            Y = i;
            const O = () => {
              (i.remove(), Y === i && (Y = null));
            };
            F.finished?.then?.(O, O);
          } else i.remove();
        } else i.remove();
      (Oe &&
        (Oe.hasAttribute("aria-expanded") &&
          Oe.setAttribute("aria-expanded", "false"),
        Oe.removeAttribute("aria-controls")),
        se && Oe?.isConnected && Oe.focus());
    }
    function T(se, ke) {
      return r?.isConnected
        ? (c(),
          (H = se || null),
          (z = doc.createElement("div")),
          (z.className = "csu-prompts"),
          (z.id = "claude-suite-home-prompts"),
          z.setAttribute("role", "group"),
          z.setAttribute("aria-label", ke),
          se?.hasAttribute("aria-expanded") &&
            se.setAttribute("aria-expanded", "true"),
          se?.setAttribute("aria-controls", z.id),
          r.appendChild(z),
          observeAnchor(),
          env.addEventListener("resize", R, {
            passive: !0,
          }),
          spatial?.onScroll
            ? (u = spatial.onScroll((Oe) => A(Oe)))
            : doc.addEventListener("scroll", Z, {
                capture: !0,
                passive: !0,
              }),
          !0)
        : !1;
    }
    function xe(se, ke = H) {
      if (l(se)) {
        (fe(!1, !1), et());
        return;
      }
      if (!z && !T(ke, chinese() ? "快捷提示词" : "Quick prompts")) return;
      let Oe = z.querySelector(".csu-prompt-copy");
      (Oe ||
        ((Oe = doc.createElement("textarea")),
        (Oe.className = "csu-prompt-copy"),
        Oe.setAttribute(
          "aria-label",
          chinese()
            ? "暂时无法插入，请复制提示词"
            : "Could not insert. Copy this prompt.",
        ),
        (Oe.readOnly = !0),
        z.appendChild(Oe)),
        (Oe.value = se),
        A(),
        Oe.focus({
          preventScroll: !0,
        }),
        Oe.select());
    }
    function Te(se, ke, Oe, pool) {
      if (!se.prompts) {
        (fe(!1, !1), xe(pool[Math.floor(Math.random() * pool.length)], ke));
        return;
      }
      const i = ke.getAttribute("aria-expanded") === "true";
      if ((fe(!1, i), i)) return;
      T(ke, se.label);
      const container = doc.createElement("div");
      ((container.className = "csu-prompts-head"),
        container.appendChild(createSvgEl(doc, iconAttributes, se.icon)));
      const labelSpan = doc.createElement("span");
      ((labelSpan.className = "csu-prompts-title"), (labelSpan.textContent = se.label));
      const O = doc.createElement("span");
      ((O.className = "csu-prompts-hint"),
        (O.textContent = chinese() ? "点击填入输入框" : "Click to insert"));
      const button = doc.createElement("button");
      ((button.type = "button"),
        (button.className = "csu-prompts-close"),
        button.setAttribute("aria-label", chinese() ? "关闭模板" : "Close prompts"),
        (button.title = chinese() ? "关闭 (Esc)" : "Close (Esc)"),
        button.appendChild(
          createSvgEl(
            doc,
            {
              width: 12,
              height: 12,
              viewBox: "0 0 16 16",
              fill: "none",
              stroke: "currentColor",
              "stroke-width": 1.5,
              "stroke-linecap": "round",
            },
            [
              [
                "path",
                {
                  d: "M4.25 4.25l7.5 7.5M11.75 4.25l-7.5 7.5",
                },
              ],
            ],
          ),
        ),
        button.addEventListener("click", () => fe(!0, !0)),
        container.append(labelSpan, O, button),
        z.appendChild(container));
      for (const w of se.prompts) {
        const M = doc.createElement("button");
        ((M.type = "button"), (M.className = "csu-prompt"));
        const re = doc.createElement("span");
        ((re.className = "csu-prompt-text"), (re.textContent = w));
        const he = doc.createElement("span");
        ((he.className = "csu-prompt-go"),
          he.setAttribute("aria-hidden", "true"),
          he.appendChild(
            createSvgEl(
              doc,
              {
                width: 14,
                height: 14,
                viewBox: "0 0 16 16",
                fill: "none",
                stroke: "currentColor",
                "stroke-width": 1.35,
                "stroke-linecap": "round",
                "stroke-linejoin": "round",
              },
              [
                [
                  "path",
                  {
                    d: "M3.5 8h9M9 4.5 12.5 8 9 11.5",
                  },
                ],
              ],
            ),
          ),
          M.append(re, he),
          M.addEventListener("click", () => xe(w)),
          z.appendChild(M));
      }
      (A(),
        z.addEventListener("keydown", (event) => {
          if (
            event.target?.matches?.("textarea") ||
            (event.key !== "ArrowDown" &&
              event.key !== "ArrowUp" &&
              event.key !== "Home" &&
              event.key !== "End")
          )
            return;
          const M = Array.from(event.currentTarget.querySelectorAll(".csu-prompt"));
          if (M.length === 0) return;
          event.preventDefault();
          const re = M.indexOf(doc.activeElement);
          let he;
          (event.key === "Home"
            ? (he = 0)
            : event.key === "End"
              ? (he = M.length - 1)
              : event.key === "ArrowUp"
                ? (he = re <= 0 ? M.length - 1 : re - 1)
                : (he = (re + 1) % M.length),
            M[he].focus());
        }),
        Oe && Oe.detail === 0 && z.querySelector(".csu-prompt")?.focus());
    }
    function $e() {
      const container = doc.createElement("div");
      ((container.className = "csu-chips"), container.setAttribute("data-claude-chips", ""));
      // Keep a keyboard-interrupted cascade finished after focus leaves the row.
      container.addEventListener("focusin", () => container.setAttribute("data-edited", ""));
      const ke = doc.createElement("div");
      ke.className = "csu-chip-row";
      const zh = chinese();
      container.lang = zh ? "zh" : "en";
      const items = zh
        ? promptGroups
        : promptGroups.map((item, index) => {
            const [label, ...prompts] = english[index];
            return {
              ...item,
              label,
              prompts: item.prompts ? prompts : null,
            };
          });
      const pool = zh ? promptPool : items.flatMap((item) => item.prompts || []);
      for (const Oe of items) {
        const button = doc.createElement("button");
        ((button.type = "button"),
          (button.className = "csu-chip"),
          Oe.prompts && button.setAttribute("aria-expanded", "false"),
          button.appendChild(createSvgEl(doc, iconAttributes, Oe.icon)));
        const labelSpan = doc.createElement("span");
        ((labelSpan.textContent = Oe.label),
          button.appendChild(labelSpan),
          button.addEventListener("click", (event) => Te(Oe, button, event, pool)),
          ke.appendChild(button));
      }
      return (container.appendChild(ke), container);
    }
    let chipsHidden, fades = [];
    function stopFades() {
      for (const animation of fades) animation.cancel();
      fades = [];
    }
    function restartChips() {
      if (!r?.closest('[data-claude-cascade~="waiting"]')) return;
      stopFades();
      chipsHidden = undefined;
      et();
      if (!r.contains(doc.activeElement)) r.removeAttribute("data-edited");
    }
    function updateChips(hidden, editable) {
      if (hidden === chipsHidden) return;
      const row = r, initial = chipsHidden === undefined;
      chipsHidden = hidden;
      row.inert = hidden;
      const root = doc.documentElement;
      const animate = !initial && editable && !doc.hidden && row.animate &&
        !root.matches('[data-cs-motion="off"],[data-cs-paused],[data-claude-cse-motion-policy="off"],[data-cs-disabled~="home"],[data-claude-cse-motion-policy="quiet"]') &&
        !env.matchMedia?.("(prefers-reduced-motion:reduce),(forced-colors:active)")?.matches;
      const scale = animate ? parseFloat(v(row).getPropertyValue("--motion") || "1") : 0;
      if (!(scale > 0)) {
        stopFades();
        row.hidden = hidden;
        return;
      }
      // Sample only on empty/nonempty edges, including a reversal mid-flight.
      const buttons = Array.from(row.querySelectorAll(".csu-chip"));
      const from = buttons.map(button => row.hidden ? 0 : Number(v(button).opacity));
      stopFades();
      row.hidden = false;
      row.setAttribute("data-edited", "");
      const run = fades;
      buttons.forEach((button, index) => {
        run.push(cse.motion.animate(button, [{opacity: from[index]}, {opacity: hidden ? 0 : 1}], {
          duration: (hidden ? 155 : 265) * scale,
          delay: (hidden ? (buttons.length - index - 1) * 26 : index * 60) * scale,
          easing: "ease-out", fill: "both"
        }, "home", true));
      });
      Promise.allSettled(run.map(item => item.finished)).then(() => {
        if (run !== fades) return;
        row.hidden = hidden;
        stopFades();
      });
    }
    function et() {
      if (!r) return;
      const se = L(),
        ke = se
          ? typeof se.value == "string"
            ? se.value
            : se.textContent
          : "",
        Oe = !String(ke || "").trim(),
        i = se ? se.getAttribute("aria-disabled") === "true" : !1,
        C = !se || !Oe || i;
      updateChips(C, se && !i);
      if (C && z) (fe(!1, !1), c());
    }
    function Qe() {
      const se =
        prefsStore.get().homeChips === !1 ? null : liveUiFirst(doc, HERO_SELECTOR);
      if (!se) {
        stopFades();
        r && (fe(!1, !1), c(), r.remove(), (r = null));
        return;
      }
      if (r && r.parentNode === se && r.lang === (chinese() ? "zh" : "en")) {
        et();
        return;
      }
      stopFades();
      chipsHidden = undefined;
      (r && (fe(!1, !1), c(), r.remove()), (r = $e()), se.appendChild(r), et());
    }
    function de() {
      const se = new Set();
      for (const i of doc.querySelectorAll(
        '[data-chat-running]:not([data-chat-running="false"])',
      )) {
        if (!liveUiElement(i) || i.closest('[hidden], [aria-hidden="true"]'))
          continue;
        const C = i.closest(
          '[data-slot="main.conversation"], [data-dockkit-pane]',
        );
        C && se.add(C);
      }
      for (const [i, C] of o)
        se.has(i) ||
          (i.getAttribute(STREAM_PHASE_ATTR) === C &&
            i.removeAttribute(STREAM_PHASE_ATTR),
          o.delete(i));
      for (const i of se) {
        const attribute = i.getAttribute(STREAM_PHASE_ATTR);
        (attribute === null || attribute === o.get(i)) &&
          (o.set(i, "live"),
          attribute !== "live" && i.setAttribute(STREAM_PHASE_ATTR, "live"));
      }
      if (prefsStore.get().replySpark === !1) {
        for (const [i, C] of t)
          i.getAttribute(TAIL_ATTR) === C && i.removeAttribute(TAIL_ATTR);
        t.clear();
        return;
      }
      const ke = new Map();
      for (const i of doc.querySelectorAll(RESPONSE_SELECTOR)) {
        if (!liveUiElement(i) || i.closest('[hidden], [aria-hidden="true"]'))
          continue;
        const C = i.closest(
          '[data-slot="main.conversation"], [data-dockkit-pane]',
        );
        C && ke.set(C, i);
      }
      const Oe = new Set(ke.values());
      for (const [i, C] of t)
        Oe.has(i) ||
          (i.getAttribute(TAIL_ATTR) === C && i.removeAttribute(TAIL_ATTR),
          t.delete(i));
      for (const [i, C] of ke) {
        const F = (De) =>
            liveUiElement(De) &&
            De.closest(
              '[data-slot="main.conversation"], [data-dockkit-pane]',
            ) === i &&
            !De.closest('[hidden], [aria-hidden="true"]'),
          O = Array.from(
            i.querySelectorAll('[data-chat-flow-kind="user"]'),
          ).filter(F),
          n = O[O.length - 1],
          w = env.Node?.DOCUMENT_POSITION_FOLLOWING ?? 4,
          M = !!(n && C.compareDocumentPosition(n) & w),
          re = Array.from(
            i.querySelectorAll(
              '[data-chat-running]:not([data-chat-running="false"])',
            ),
          ).some(F),
          he = M ? "wait" : re ? "live" : "done",
          attribute = C.getAttribute(TAIL_ATTR);
        if (attribute !== null && attribute !== t.get(C)) {
          t.delete(C);
          continue;
        }
        (t.set(C, he), attribute !== he && C.setAttribute(TAIL_ATTR, he));
      }
    }
    (stream?.setLegacyScan(de), stream?.setOnFailure(x));
    function ne() {
      ((K = 0), Qe());
    }
    const $ = () => {
        K || (K = cse.schedule(ne));
      },
      unsubChips = chipLocale?.subscribe?.($),
      ze = domBus.subscribe(
        (se) =>
          domBus.recordClosest(se, CHAT_FLOW_SELECTOR)
            ? !1
            : domBus.changesStructure(se, HOME_STRUCTURE),
        $,
        MUTATION_CHILD,
      ),
      at = prefsStore.subscribe(() => {
        (x(), $(), stream?.refresh());
      }),
      Re = (se) => {
        se.target?.closest?.("[data-composer-input]") && et();
      },
      Ke = (se) => {
        z && r && !r.contains(se.target) && fe(!1);
      },
      Pe = (event) => {
        if (event.key !== "Escape" || isComposing(event) || !z) return;
        const ke = r.contains(event.target);
        (fe(ke), ke && (event.preventDefault(), event.stopPropagation()));
      };
    return (
      doc.addEventListener("claude-suite:cascade", restartChips),
      doc.addEventListener("input", Re, !0),
      doc.addEventListener("pointerdown", Ke, !0),
      doc.addEventListener("keydown", Pe, !0),
      ne(),
      stream?.refresh(),
      () => {
        (offTheme?.(), offActivity?.(), unsubChips?.(),
          ze(),
          y(),
          stream?.setLegacyScan(null),
          stream?.setOnFailure(null),
          at(),
          K && cse.cancel(K),
          stopFades(),
          doc.removeEventListener("claude-suite:cascade", restartChips),
          doc.removeEventListener("input", Re, !0),
          doc.removeEventListener("pointerdown", Ke, !0),
          doc.removeEventListener("keydown", Pe, !0),
          fe(!1, !1),
          c(),
          r && r.remove(),
          x());
      }
    );
  }
  return {
    installClaudeDetails,
  };
}
