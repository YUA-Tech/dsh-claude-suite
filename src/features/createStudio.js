import { inspectHostAnchors } from "../engine/hostAnchors.js";
import { parseConfig } from "../util/parseConfig.js";
import { withinBytes } from "../util/withinBytes.js";
import { capsuleRef, installSwitchDrag, springCapsule } from "./capsule.js";
export default function initCreateStudio() {
  function createStudio() {
    const key = "claude-suite-motion-v3";
    const modules = {
      thinking: "思考指示器",
      digits: "数字滚轮",
      composer: "输入区形变",
      layout: "布局过渡",
      history: "历史消息入场",
      stream: "流式揭示",
      feedback: "按压与图标",
      home: "首页入场",
      sidebar: "侧栏",
      heat: "热力图",
      slider: "推理滑块",
      surface: "弹窗与菜单",
      theme: "主题切换",
    };
    const en = {
      thinking: "Thinking indicator",
      digits: "Digit reels",
      composer: "Composer",
      layout: "Layout",
      history: "Message history",
      stream: "Streaming",
      feedback: "Press and icons",
      home: "Home entrance",
      sidebar: "Sidebar",
      heat: "Heatmap",
      slider: "Reasoning slider",
      surface: "Dialogs and menus",
      theme: "Theme switch",
    };
    const profiles = {
      burst: {
        duration: 460,
        lag: 18,
        gate: 120,
        merge: 84,
      },
      clock: {
        duration: 360,
        lag: 18,
        gate: 90,
        merge: 50,
      },
      tokens: {
        duration: 660,
        lag: 54,
        gate: 195,
        merge: 100,
      },
      number: {
        duration: 600,
        lag: 48,
        gate: 68,
        merge: 48,
      },
    };
    const foldMs = 280,
      foldCurve = "cubic-bezier(.32,.08,.22,1)";
    const roll = (k) => profiles[k] || profiles.number,
      landMs = 268,
      heatMs = 200,
      rippleMs = 940,
      fadeMs = 110;
    const snapMs = (dx, w) =>
      172 + Math.min(1, Math.abs(dx) / Math.max(1, w)) * 48;
    const snapTrack = (motion, dx, duration, velocity) =>
      motion.poseTransition({ x: dx }, { x: 0 }, duration,
        "cubic-bezier(.22,1,.36,1)", velocity);
    const land = (v, stretch = 0) => {
      const a = Math.min(
        0.15,
        (0.042 + 0.038 * Math.abs(v || 0)) * value.intensity,
      );
      return [
        {
          scale: (1.08 + stretch) + " " + (1.08 - stretch * 0.55),
        },
        {
          scale: 1 + a * 0.65 + " " + (1 - a * 0.75),
          offset: 0.36,
        },
        {
          scale: 1 - a * 0.28 + " " + (1 + a * 0.33),
          offset: 0.67,
        },
        {
          scale: "1",
        },
      ];
    };
    const presets = {
      calm: ["轻柔", 0.9, 0.55, "cubic-bezier(.28,.62,.26,1)"],
      standard: ["自然", 1, 1, "cubic-bezier(.22,1,.36,1)"],
      crisp: ["利落", 1.35, 0.8, "cubic-bezier(.16,.87,.3,1)"],
    };
    const defaults = () => ({
      version: 3,
      enabled: true,
      preset: "standard",
      speed: 1,
      intensity: 1,
      modules: Object.fromEntries(Object.keys(modules).map((k) => [k, true])),
    });
    const listeners = new Set();
    let value = defaults(),
      ctx = null,
      reduced = false,
      forced = false,
      zero = false,
      quiet = false,
      saved = true;
    function parse(text) {
      if (!withinBytes(text, 4096))
        throw Error("配置大小无效");
      const data = parseConfig(text),
        out = defaults();
      if (
        data?.version !== 3 ||
        // Recognize the legacy off flag but never apply it to CSE.
        Object.keys(data).some(k => !Object.hasOwn(out, k) && !(k === "cseMode" && data[k] === "off")) ||
        !data.modules || typeof data.modules !== "object" || Array.isArray(data.modules) ||
        Object.keys(data.modules).some(k => !Object.hasOwn(modules, k)) ||
        !Object.hasOwn(presets, data.preset) ||
        typeof data.preset !== "string" ||
        typeof data.enabled !== "boolean" ||
        !Number.isFinite(data.speed) ||
        data.speed < 0.5 ||
        data.speed > 2 ||
        !Number.isFinite(data.intensity) ||
        data.intensity < 0.1 ||
        data.intensity > 1.5
      )
        throw Error("配置格式或数值无效");
      for (const k of Object.keys(modules)) {
        if (
          ["home", "sidebar", "heat", "slider", "surface", "theme"].includes(
            k,
          ) &&
          !Object.hasOwn(data.modules || {}, k)
        )
          continue;
        if (typeof data.modules?.[k] !== "boolean")
          throw Error("模块配置不完整");
        out.modules[k] = data.modules[k];
      }
      return {
        ...out,
        enabled: data.enabled,
        preset: data.preset,
        speed: data.speed,
        intensity: data.intensity,
      };
    }
    const subscribe = (fn) => {
      listeners.add(fn);
      return () => listeners.delete(fn);
    };
    // CSE can call policy() synchronously inside refresh(). Publish the final
    // snapshot once, so a single change cannot restart every module twice.
    let published = null, publishedState = -1, syncing = false;
    function broadcast() {
      if (!ctx || syncing) return;
      const paused = !!blocked();
      const state = Number(paused) | (quiet << 1) | (reduced << 2) | (forced << 3) |
        (zero << 4) | ((ctx.env.document.visibilityState === "hidden") << 5);
      if (published === value && publishedState === state) return;
      published = value;
      publishedState = state;
      ctx.env.document.documentElement.toggleAttribute?.("data-cs-paused", paused);
      for (const fn of [...listeners]) {
        try { fn(); } catch {}
      }
    }
    function reconcile() {
      syncing = true;
      try { ctx.cse.motion.refresh(); }
      finally { syncing = false; }
      broadcast();
    }
    const disabled = (k) => !value.enabled || value.modules[k] === false;
    const blocked = (k) =>
      disabled(k) ||
      quiet ||
      reduced ||
      forced ||
      zero ||
      ctx?.env.document.hidden || ctx?.env.document.visibilityState === "hidden";
    function policy(p) {
      if (!ctx) return;
      // A policy transition can precede the media registry callback on restoration.
      const next = p === "quiet" || p === "off";
      const rm = ctx.media.matches("(prefers-reduced-motion: reduce)");
      const hc = ctx.media.matches("(forced-colors: active)");
      if (next !== quiet || reduced !== rm || forced !== hc) {
        quiet = next;
        reduced = rm;
        forced = hc;
        broadcast();
      }
    }
    function put(next, persist = true) {
      if (ctx && published && value.enabled === next.enabled &&
          value.speed === next.speed && value.intensity === next.intensity &&
          value.preset === next.preset &&
          Object.keys(modules).every(k => value.modules[k] === next.modules[k]) &&
          (!persist || saved)) return;
      value = next;
      if (!ctx) return;
      const { env, cse, cssCompute } = ctx,
        root = env.document.documentElement;
      if (persist)
        try {
          env.localStorage.setItem(key, JSON.stringify(value));
          saved = true;
        } catch {
          saved = false;
        }
      const off = Object.keys(modules).filter(disabled).join(" ");
      cse.style.attribute(root, "data-cs-disabled", off);
      cse.style.attribute(root, "data-cs-motion", value.enabled ? "on" : "off");
      cse.style.property(
        root,
        "--cs-rate",
        String(value.enabled ? 1 / value.speed : 0),
      );
      cse.style.property(root, "--cs-icon-ease", foldCurve);
      cse.style.property(
        root,
        "--cs-fold",
        foldMs / value.speed + "ms " + foldCurve,
      );
      cse.style.property(root, "--cs-force", String(value.intensity));
      cse.style.property(root, "--cs-curve", presets[value.preset][3]);
      cssCompute.invalidate();
      reconcile();
    }
    function install(d) {
      ctx = d;
      const { env, cse, media, cssCompute } = d,
        scope = cse.resources.scope(),
        root = env.document.documentElement;
      let check = 0,
        dead = false;
      function load() {
        try {
          const raw = env.localStorage?.getItem(key);
          put(raw ? parse(raw) : defaults(), false);
        } catch {
          put(defaults(), false);
        }
      }
      function syncMedia() {
        reduced = media.matches("(prefers-reduced-motion: reduce)");
        forced = media.matches("(forced-colors: active)");
        const attribute = root.getAttribute("data-claude-cse-motion-policy");
        quiet = attribute === "quiet" || attribute === "off";
      }
      function sync() {
        if (dead) return;
        syncMedia();
        reconcile();
      }
      scope.own(() => {
        dead = true;
        if (check) cse.cancel(check);
        for (const k of [
          "--cs-icon-ease",
          "--cs-fold",
          "--cs-rate",
          "--cs-force",
          "--cs-curve",
        ])
          root.style.removeProperty(k);
        for (const k of [
          "data-cs-motion",
          "data-cs-disabled",
          "data-cs-paused",
        ])
          root.removeAttribute(k);
        published = null;
        publishedState = -1;
        ctx = null;
        zero = quiet = reduced = forced = false;
        value = defaults();
      });
      scope.own(
        cssCompute.onInvalidate(() => {
          if (check || dead) return;
          check = cse.schedule(() => {
            check = 0;
            if (dead) return;
            policy(root.getAttribute("data-claude-cse-motion-policy"));
            const next =
              value.enabled &&
              !reduced &&
              !forced &&
              !env.document.hidden &&
              cssCompute.motionScale() === 0;
            if (next !== zero) {
              zero = next;
              reconcile();
            }
          }, "read");
        }),
      );
      for (const query of [
        "(prefers-reduced-motion: reduce)",
        "(forced-colors: active)",
      ])
        scope.own(media.subscribe(query, sync));
      scope.listen(env.document, "visibilitychange", sync);
      scope.listen(env, "storage", (event) => {
        if (!event.key || event.key === key) load();
      });
      syncMedia();
      load();
      return () => scope.dispose();
    }
    function Panel({ react: React }) {
      const createElement = React.createElement,
        [, redraw] = React.useState(0),
        [json, setJson] = React.useState(""),
        [status, message] = React.useState(""),
        [inspection, setInspection] = React.useState(null);
      React.useEffect(() => ctx?.locale?.subscribe?.(() => { message(""); redraw(x => x + 1); }), []);
      const zh = /^zh/i.test(
          ctx?.env.document.documentElement.lang ||
            ctx?.env.navigator.language ||
            "zh",
        ),
        t = (a, b) => (zh ? a : b),
        names = zh ? modules : en;
      React.useEffect(() => subscribe(() => redraw((x) => x + 1)), []);
      React.useEffect(
        () => ctx?.contracts?.subscribe?.(() => redraw((x) => x + 1)),
        [],
      );
      React.useEffect(
        () => ctx?.toggles?.subscribe?.(() => redraw((x) => x + 1)),
        [],
      );
      const health = ctx?.contracts?.status?.() ?? [],
        switches = ctx?.modules ?? [],
        switchState = ctx?.toggles?.get?.() ?? {},
        healthState = (state) =>
          state === "ok"
            ? t("正常", "Normal")
            : state === "degraded"
              ? t("已降级", "Degraded")
              : state === "pending"
                ? t("探测中", "Probing")
                : state === "off"
                  ? t("已关闭", "Off")
                  : t("未安装", "Not installed");
      const edit = (patch) => {
        message("");
        put({
          ...value,
          ...patch,
        });
      };
      const toggle = (name, on, change) =>
        createElement(
          "div",
          {
            key: name,
            className: "csp-row",
          },
          createElement(
            "span",
            {
              className: "csp-lab",
            },
            name,
          ),
          createElement("button", {
            type: "button",
            className: "csp-switch",
            role: "switch",
            "aria-label": name,
            "aria-checked": on,
            onClick: () => change(!on),
          }),
        );
      const button = (s, fn, props = {}) =>
        createElement(
          "button",
          {
            type: "button",
            className: "csp-btn",
            onClick: fn,
            ...props,
          },
          s,
        );
      const slider = (k, label, min, max) =>
        createElement(
          "label",
          {
            className: "csp-row",
          },
          label + " " + Math.round(value[k] * 100) + "%",
          createElement("input", {
            type: "range",
            style: { "--progress": (value[k] - min) / (max - min) * 100 + "%" },
            min,
            max,
            step: 0.05,
            "aria-label": label,
            value: value[k],
            onChange: (e) =>
              edit({
                [k]: +e.target.value,
              }),
          }),
        );
      return createElement(
        "section",
        {
          className: "csp-card cs-studio",
        },
        createElement(
          "header",
          {
            className: "csp-head",
          },
          createElement("h3", null, t("动效工作室", "Motion Studio")),
          createElement(
            "p",
            {
              className: "csp-desc",
            },
            !value.enabled
              ? t("动效已关闭", "Motion is off")
              : reduced
                ? t("系统已开启减少动态效果", "System reduced motion is on")
                : forced
                  ? t("强制颜色模式已暂停装饰", "Forced colors paused motion")
                  : blocked()
                    ? t("当前场景暂停装饰", "Motion paused")
                    : t("当前风格 · ", "Preset · ") +
                      (zh
                        ? presets[value.preset][0]
                        : {
                            calm: "Gentle",
                            standard: "Natural",
                            crisp: "Crisp",
                            custom: "Custom",
                          }[value.preset] || value.preset) +
                      t("　设置仅保存在本机", " · Stored locally"),
          ),
        ),
        toggle(t("启用动效", "Enable motion"), value.enabled, (enabled) =>
          edit({
            enabled,
          }),
        ),
        createElement(
          "div",
          {
            className: "csp-pills cs-studio-presets",
            ref: capsuleRef(ctx?.cse?.frames?.switches),
            role: "group",
            "aria-label": t("动效风格预设", "Motion presets"),
          },
          ...Object.entries(presets).map(
            ([preset, [label, speed, intensity]]) =>
              createElement(
                "button",
                {
                  key: preset,
                  type: "button",
                  className:
                    "csp-pill" + (value.preset === preset ? " is-on" : ""),
                  "aria-pressed": value.preset === preset,
                  onClick: () =>
                    edit({
                      preset,
                      speed,
                      intensity,
                    }),
                },
                zh
                  ? label
                  : {
                      calm: "Gentle",
                      standard: "Natural",
                      crisp: "Crisp",
                    }[preset],
              ),
          ),
        ),
        slider("speed", t("速度", "Speed"), 0.5, 2),
        slider("intensity", t("强度", "Intensity"), 0.1, 1.5),
        createElement(
          "details",
          null,
          createElement("summary", null, t("分项动效", "Modules")),
          ...Object.entries(names).map(([k, name]) =>
            toggle(
              name,
              value.modules[k],
              (on) => {
                edit({
                  modules: {
                    ...value.modules,
                    [k]: on,
                  },
                });
              },
            ),
          ),
        ),
        createElement(
          "details",
          null,
          createElement("summary", null, t("导入与导出", "Import and export")),
          createElement("textarea", {
            className: "csp-field csp-area",
            maxLength: 4096,
            "aria-label": t("动效配置 JSON", "Motion profile JSON"),
            value: json,
            onChange: (e) => setJson(e.target.value),
          }),
          createElement(
            "div",
            {
              className: "csp-actions",
            },
            button(t("导出 JSON", "Export JSON"), () => {
              setJson(JSON.stringify(value, null, 2));
              message(t("配置已生成，可复制上方内容", "Profile ready to copy"));
            }),
            button(t("导入 JSON", "Import JSON"), () => {
              try {
                put(parse(json));
                message(t("已应用配置", "Profile applied"));
              } catch {
                message(
                  t(
                    "配置无效，已保留当前设置",
                    "Invalid profile. Current settings retained.",
                  ),
                );
              }
            }),
            button(t("恢复默认", "Reset"), () => {
              put(defaults());
              message(t("已恢复默认", "Defaults restored"));
            }),
          ),
        ),
        switches.length
          ? createElement(
              "div",
              {
                className: "csp-health",
              },
              createElement(
                "h4",
                {
                  className: "csp-health-title",
                },
                t("功能开关", "Modules"),
              ),
              ...switches.map((item) =>
                createElement(
                  "div",
                  {
                    key: item.key,
                    className: "csp-health-row",
                    "data-state": switchState[item.key] === false ? "off" : "ok",
                  },
                  createElement("span", {
                    className: "csp-health-dot",
                    "aria-hidden": true,
                  }),
                  createElement(
                    "span",
                    {
                      className: "csp-health-name",
                    },
                    zh ? item.label : item.labelEn,
                  ),
                  createElement("button", {
                    type: "button",
                    className: "csp-switch",
                    role: "switch",
                    "aria-label": zh ? item.label : item.labelEn,
                    "aria-checked": switchState[item.key] !== false,
                    onClick: () =>
                      ctx?.toggles?.set?.(
                        item.key,
                        switchState[item.key] === false,
                      ),
                  }),
                ),
              ),
              createElement(
                "p",
                {
                  className: "csp-health-hint",
                },
                t(
                  "关闭后该模块完全卸载：监听、样式与定时器一并释放。",
                  "Off unloads the module entirely: listeners, styles and timers are released.",
                ),
              ),
            )
          : null,
        health.length
          ? createElement(
              "div",
              {
                className: "csp-health",
              },
              createElement(
                "h4",
                {
                  className: "csp-health-title",
                },
                t("模块健康状态", "Module health"),
              ),
              button(t("检查当前页面锚点", "Inspect current page"), () => setInspection(inspectHostAnchors(ctx.env.document))),
              inspection && createElement("div", {style:{gridColumn:"1 / -1",overflowWrap:"anywhere"}},
                createElement("p", null, t("仅检查当前页面的关键锚点，共 ", "Selected anchors on this page only ("),
                  inspection.reduce((sum, group) => sum + group.rows.length, 0),
                  t(" 项，不覆盖全部宿主选择器。", "). Other host selectors are not checked.")),
                t("✓ 已匹配　– 当前场景未出现　! 选择器异常", "✓ Matched   – Absent in this scene   ! Selector error"),
                ...inspection.map(group => createElement("details", {key:group.en},
                  createElement("summary", null, t(group.zh, group.en), " ", group.rows.filter(row => row.state === "✓").length, "/", group.rows.length),
                  ...group.rows.map(row => createElement("div", {key:row.selector}, row.state, " ", row.selector))))),
              ...health.map((item) =>
                createElement(
                  "div",
                  {
                    key: item.name,
                    className: "csp-health-row",
                    "data-state": item.state,
                  },
                  createElement("span", {
                    className: "csp-health-dot",
                    "aria-hidden": true,
                  }),
                  createElement(
                    "span",
                    {
                      className: "csp-health-name",
                    },
                    zh ? item.label : item.labelEn,
                  ),
                  createElement(
                    "span",
                    {
                      className: "csp-health-state",
                    },
                    healthState(item.state),
                  ),
                  item.missing?.length
                    ? createElement(
                        "details",
                        {
                          className: "csp-health-missing",
                        },
                        createElement("summary", null, t("缺失锚点", "Missing anchors")),
                        item.missing.map(id => item.anchors?.find(anchor => anchor.id === id)?.selector || id).join(" / "),
                      )
                    : item.reason
                      ? createElement(
                          "span",
                          {
                            className: "csp-health-missing",
                          },
                          item.name + " · " + item.reason,
                        )
                      : null,
                ),
              ),
            )
          : null,
        createElement(
          "span",
          {
            className: "csp-note",
            role: "status",
          },
          saved
            ? status
            : t(
                "本地存储不可写，本次修改仅在当前页面有效",
                "Storage unavailable. Changes apply to this page only.",
              ),
        ),
      );
    }
    const curve = () => presets[value.preset][3];
    const stagger = (i) => (Math.min(i, 6) * 22) / value.speed;
    return {
      snapMs,
      snapTrack,
      land,
      landMs,
      heatMs,
      rippleMs,
      fadeMs,
      roll,
      install,
      Panel,
      parse,
      subscribe,
      policy,
      blocked,
      disabled,
      curve,
      stagger,
      capsuleRef: () => capsuleRef(ctx?.cse?.frames?.switches),
      springCapsule,
      installSwitchDrag,
      speed: () => value.speed,
      force: () => value.intensity,
      suppressed: () => !value.enabled || zero || forced,
    };
  }
  return createStudio;
}
