export default function initPersona(
  studio,
  commonModule,
  selectorsModule,
  preferencesModule,
) {
  const capsuleRef = studio?.capsuleRef || (() => () => {});
  let localeEnv = globalThis;
  const english = new Map([
  [
    "Claude 个性化分区",
    "Claude personalization sections"
  ],
  [
    "动效工作室",
    "Motion Studio"
  ],
  [
    "标准",
    "Standard"
  ],
  [
    "自适应随负载调节。品质优先保留完整动效。性能保留首页入场，减少装饰动效和后台任务占用。关闭后新任务直接按帧执行。",
    "Adaptive adjusts to load. Quality keeps all effects. Performance preserves the home entrance while reducing decorative motion and background work. Off schedules new tasks directly by frame."
  ],
  [
    "自适应在消息行达到 80 条时启用，仅优化符合条件的历史消息。",
    "Adaptive starts at 80 message rows. Only eligible past messages are optimized."
  ],
  [
    "外观",
    "Appearance"
  ],
  [
    "只改界面，立即生效。",
    "Interface changes take effect immediately."
  ],
  [
    "聊天字体",
    "Chat font"
  ],
  [
    "默认",
    "Default"
  ],
  [
    "衬线",
    "Serif"
  ],
  [
    "无衬线",
    "Sans serif"
  ],
  [
    "系统",
    "System"
  ],
  [
    "易读",
    "Readable"
  ],
  [
    "首页快捷胶囊",
    "Home shortcuts"
  ],
  [
    "回复末尾的星标",
    "Star at the end of replies"
  ],
  [
    "阅读与执行",
    "Reading and execution"
  ],
  [
    "排版只应用到回复正文。",
    "Typography applies only to reply text."
  ],
  [
    "性能",
    "Performance"
  ],
  [
    "称呼",
    "Display name"
  ],
  [
    "例如：小明",
    "e.g. Alex"
  ],
  [
    "首页问候使用；留空称「开发者」。",
    "Used in home greetings. Leave blank for Developer."
  ],
  [
    "宿主设置不可写，偏好保存在此浏览器本地。",
    "Host settings are read-only. Preferences are saved in this browser."
  ],
  [
    "本地存储不可写：关闭页面后不保证保留。",
    "Local storage is unavailable. Changes may be lost when you close this page."
  ],
  [
    "纸面色温",
    "Paper tone"
  ],
  [
    "界面表面渐变",
    "Surface gradients"
  ],
  [
    "为输入框、设置弹窗、用量卡片、菜单与胶囊叠加柔和光泽渐变；关闭后保持纯色纸面质感。",
    "Add a soft warm gradient wash to cards, modals, menus, and chips. Turn off for flat solid paper surfaces."
  ],
  [
    "经典暖纸",
    "Classic warm"
  ],
  [
    "羊皮纸",
    "Parchment"
  ],
  [
    "护眼柔光",
    "Soft light"
  ],
  [
    "侧栏折叠悬停预览",
    "Preview collapsed sidebar on hover"
  ],
  [
    "开启",
    "On"
  ],
  [
    "关闭",
    "Off"
  ],
  [
    "阅读密度",
    "Reading density"
  ],
  [
    "原有",
    "Native"
  ],
  [
    "紧凑",
    "Compact"
  ],
  [
    "舒适",
    "Comfortable"
  ],
  [
    "宽松",
    "Spacious"
  ],
  [
    "正文字号",
    "Text size"
  ],
  [
    "小",
    "Small"
  ],
  [
    "大",
    "Large"
  ],
  [
    "正文行宽",
    "Line width"
  ],
  [
    "窄",
    "Narrow"
  ],
  [
    "宽",
    "Wide"
  ],
  [
    "Claude 推理滑块",
    "Claude reasoning slider"
  ],
  [
    "CSE 渲染优化",
    "CSE rendering"
  ],
  [
    "自适应",
    "Adaptive"
  ],
  [
    "品质",
    "Quality"
  ],
  [
    "长对话离屏优化（实验）",
    "Offscreen rendering for long chats (experimental)"
  ],
  [
    "用量热力图",
    "Usage heatmap"
  ],
  [
    "控制已删除会话的统计保留方式，或一键清空热力图数据。",
    "Control whether deleted sessions stay in the heatmap, or clear heatmap data."
  ],
  [
    "删除会话时保留热力图用量",
    "Keep deleted sessions in heatmap"
  ],
  [
    "关闭时（默认），删除会话会同步从热力图移除其 Token 用量与会话记录；开启后则保留历史统计。",
    "Off by default: deleting a session also removes its tokens and session count from the heatmap. Turn on to keep historical stats."
  ],
  [
    "清除热力图用量记录",
    "Clear heatmap usage records"
  ],
  [
    "一键清空热力图中的 Token 用量与会话记录数量，不会删除实际会话。",
    "Clear token usage and session counts from the heatmap without deleting actual sessions."
  ],
  [
    "一键清除",
    "Clear records"
  ],
  [
    "确认清除",
    "Confirm clear"
  ],
  [
    "取消",
    "Cancel"
  ],
  [
    "已清除热力图记录",
    "Heatmap records cleared"
  ],
  [
    "」",
    "”"
  ]
]);
  const tr = text => commonModule.isZhLocale?.(localeEnv) !== false ? text : english.get(text) ?? text;
  const {
      hasOwn,
      withTimeout,
    } = commonModule,
    { isComposing } = selectorsModule,
    {
      CHAT_FONTS,
      PREF_DEFAULTS,
      PREF_KEY,
      READING_DEFAULTS,
      READING_OPTIONS,
      rawName,
      readingValue,
    } = preferencesModule,
    namespace = "claude-suite",
    defaults = Object.freeze({ ...PREF_DEFAULTS }),
    arrowKeys = new Set([
      "ArrowLeft",
      "ArrowRight",
      "ArrowUp",
      "ArrowDown",
      "Home",
      "End",
    ]),
    readingOptionsByKey = new Map(READING_OPTIONS.map((u) => [u.key, u]));
  function validPersonaFields(input) {
    const result = {};
    if (!input || typeof input != "object" || Array.isArray(input)) return result;
    for (const field of Object.keys(defaults)) {
      if (!hasOwn(input, field)) continue;
      const value = input[field];
      if (field === "displayName") typeof value == "string" && (result[field] = rawName(value));
      else if (field === "chatFont")
        (value === "default" || CHAT_FONTS.includes(value)) && (result[field] = value);
      else {
        const option = readingOptionsByKey.get(field);
        (option
          ? option.choices.some((choice) => choice[0] === value)
          : typeof defaults[field] == "boolean" && typeof value == "boolean") && (result[field] = value);
      }
    }
    return result;
  }

  function K(u) {
    if (!u || !Array.isArray(u.namespaces)) return null;
    const t = u.namespaces.find((o) => o?.ns === namespace);
    return t &&
      typeof t.value == "object" &&
      t.value !== null &&
      !Array.isArray(t.value) &&
      Number.isSafeInteger(t.revision) &&
      t.revision >= 0
      ? {
          row: t,
          writable: u.writable === !0,
        }
      : null;
  }
  function installClaudePersona(host, React, { env, prefsStore }) {
    localeEnv = env;
    const createElement = React.createElement;
    let L = {
        ...defaults,
      },
      l,
      c = null,
      d = null,
      A = null,
      R = Promise.resolve(),
      Z = 0,
      fe = !0;
    const T = (Re) => {
        try {
          if (typeof host.get == "function") {
            const Pe = host.get("remote." + Re);
            if (Pe) return Pe;
          }
          const remote = host.remote;
          return (remote && remote[Re]) || null;
        } catch {
          return null;
        }
      },
      xe = () => T("settings");
    function $e() {
      let Re = {};
      try {
        Re = validPersonaFields(
          JSON.parse(env.localStorage?.getItem(PREF_KEY) || "null"),
        );
      } catch {}
      return {
        ...Re,
        ...validPersonaFields(prefsStore.getVolatilePrefs()),
      };
    }
    function et(Re) {
      const Ke = validPersonaFields(Re),
        Pe = {
          ...$e(),
          ...Ke,
        };
      try {
        (env.localStorage.setItem(PREF_KEY, JSON.stringify(Pe)),
          prefsStore.setVolatilePrefs({}),
          (fe = !0));
      } catch {
        (prefsStore.setVolatilePrefs(Pe), (fe = !1));
      }
      return fe;
    }
    function Qe(Re) {
      const Ke = validPersonaFields(Re);
      ((L = {
        ...L,
        ...Ke,
      }),
        et(Ke) ||
          console.warn(
            "[claude-suite] persona preferences retained for this page only",
          ));
    }
    function de(Re) {
      const Ke = Object.fromEntries(
        Object.entries(validPersonaFields(Re)).filter(
          ([Pe]) => !hasOwn(READING_DEFAULTS, Pe),
        ),
      );
      (prefsStore.setHostPrefs(Ke),
        (L = {
          ...defaults,
          ...Ke,
          ...$e(),
        }));
    }
    function ne(Re = !1) {
      const Ke = xe();
      if (
        (Ke !== d && ((d = Ke), (l = void 0), (c = null), (Z = 0), (A = null)),
        !Ke || typeof Ke.describe != "function")
      )
        return ((c = !1), (l = void 0), de({}), Promise.resolve(!1));
      if (A) return A;
      if (!Re && c === !1 && Date.now() < Z) return Promise.resolve(!1);
      const Pe = (async () => {
        try {
          const se = await withTimeout(() => Ke.describe(), 2500);
          if (d !== Ke) return !1;
          const ke = K(se);
          return ke
            ? ((l = ke.row.revision),
              de(ke.row.value),
              (c = ke.writable && typeof Ke.update == "function"),
              (Z = c ? 0 : Date.now() + 3e4),
              c)
            : ((c = !1), (l = void 0), (Z = Date.now() + 3e4), de({}), !1);
        } catch {
          return (
            d === Ke && ((c = !1), (l = void 0), (Z = Date.now() + 3e4)),
            !1
          );
        }
      })();
      return (
        (A = Pe),
        Pe.finally(() => {
          A === Pe && (A = null);
        }),
        Pe
      );
    }
    function $(Re) {
      const Ke = validPersonaFields(Re);
      Qe(Ke);
      const Pe = Object.fromEntries(
        Object.entries(Ke).filter(([Oe]) => !hasOwn(READING_DEFAULTS, Oe)),
      );
      if (!Object.keys(Pe).length) return Promise.resolve(!0);
      const se = async () => {
          const Oe = xe();
          if (
            !Oe ||
            typeof Oe.update != "function" ||
            ((Oe !== d || c !== !0) && !(await ne())) ||
            Oe !== d ||
            c !== !0 ||
            !Number.isSafeInteger(l)
          )
            return !1;
          for (let index = 0; index < 2; index++)
            try {
              const C = await withTimeout(() => Oe.update(namespace, Pe, l));
              return d !== Oe
                ? !1
                : C?.ns !== namespace ||
                    !Number.isSafeInteger(C.revision) ||
                    C.revision < l ||
                    !C.value ||
                    typeof C.value != "object" ||
                    Array.isArray(C.value)
                  ? ((c = !1), (l = void 0), (Z = Date.now() + 3e4), !1)
                  : ((l = C.revision), (c = !0), !0);
            } catch (error) {
              if (
                error?.code === "settings/conflict" &&
                index === 0 &&
                (await ne(!0)) &&
                Oe === d
              )
                continue;
              return ((c = !1), (l = void 0), (Z = Date.now() + 3e4), !1);
            }
          return !1;
        },
        ke = R.then(se, se);
      return ((R = ke.catch(() => !1)), ke);
    }
    function ze(Re) {
      const options = Re.options,
        Pe = options.findIndex((Oe) => Oe.value === Re.value),
        se = Pe >= 0 ? Pe : 0,
        ke = env.getComputedStyle || globalThis.getComputedStyle;
      return createElement(
        "div",
        {
          className: "csp-pills",
          ref: capsuleRef(),
          role: "radiogroup",
          "aria-label": Re.label,
        },
        options.map((Oe, i) =>
          createElement(
            "button",
            {
              key: Oe.value,
              type: "button",
              role: "radio",
              "aria-checked": Oe.value === Re.value,
              tabIndex: i === se ? 0 : -1,
              className: "csp-pill" + (Oe.value === Re.value ? " is-on" : ""),
              onKeyDown: (event) => {
                if (
                  event.defaultPrevented ||
                  isComposing(event) ||
                  event.altKey ||
                  event.ctrlKey ||
                  event.metaKey ||
                  event.shiftKey ||
                  !arrowKeys.has(event.key)
                )
                  return;
                event.preventDefault();
                const F = Pe >= 0 ? Pe : i,
                  parentElement = event.currentTarget.parentElement,
                  n = parentElement ? ke(parentElement).direction === "rtl" : !1;
                let w;
                if (event.key === "Home") w = 0;
                else if (event.key === "End") w = options.length - 1;
                else if (event.key === "ArrowUp") w = (F <= 0 ? options.length : F) - 1;
                else if (event.key === "ArrowDown") w = (F + 1) % options.length;
                else {
                  const re = (event.key === "ArrowRight") !== n;
                  w = (F + (re ? 1 : -1) + options.length) % options.length;
                }
                const M = parentElement ? parentElement.querySelectorAll('button[role="radio"]') : [];
                (Re.onPick(options[w].value), M[w]?.focus());
              },
              onClick: () => Re.onPick(Oe.value),
            },
            Oe.label,
          ),
        ),
      );
    }
    function at() {
      const [, setLanguage] = React.useState(0);
      React.useEffect(() => host.locale?.subscribe?.(() => setLanguage(i => i + 1)), []);
      const [Re, Ke] = React.useState(() => ({
          ...defaults,
          ...$e(),
        })),
        [i, C] = React.useState(null),
        [F, O] = React.useState(fe),
        [tab, setTab] = React.useState("appearance"),
        [clearStage, setClearStage] = React.useState("idle"),
        n = React.useRef(!0);
      const clearHeatmapUsage = () => {
        try {
          const store = env.localStorage;
          if (store?.setItem && typeof store.key === "function") {
            const clearedAt = Date.now();
            const journalPrefix = "claudeSuiteTokenLedger:journal:v2:";
            const journalKeys = [];
            for (let idx = 0, len = store.length; idx < len; idx++) {
              const keyName = store.key(idx);
              if (typeof keyName === "string" && keyName.startsWith(journalPrefix))
                journalKeys.push(keyName);
            }
            store.setItem(
              "claudeSuiteTokenLedger",
              JSON.stringify({ days: {}, sessions: {}, importedMarks: {}, clearedAt }),
            );
            store.removeItem?.("claudeSuiteTokenLedger:forgotten:v1");
            store.removeItem?.("claudeSuiteSessionTokens");
            for (const keyName of journalKeys) store.removeItem?.(keyName);
          }
        } catch {}
        try {
          env.dispatchEvent?.(new (env.CustomEvent || CustomEvent)("claude-suite:usage-clear"));
        } catch {}
        setClearStage("done");
      };
      React.useEffect(() => {
        let k = !0;
        return (
          (n.current = !0),
          ne()
            .then((oe) => {
              k &&
                (Ke({
                  ...L,
                }),
                C(oe),
                prefsStore.apply());
            })
            .catch(() => {}),
          () => {
            ((k = !1), (n.current = !1));
          }
        );
      }, []);
      const M = async (k, oe = {}) => {
          const pe = validPersonaFields(k);
          if (
            (Ke((tt) => ({
              ...tt,
              ...pe,
            })),
            oe.remote === !1)
          ) {
            (Qe(pe), O(fe), prefsStore.apply());
            return;
          }
          const ee = $(pe).catch(() => !1);
          (O(fe), prefsStore.apply());
          const Fe = await ee;
          n.current && C(Fe);
        },
        De = (k, oe, pe, Ve = "") =>
          createElement(
            "div",
            {
              className: "csp-row" + (Ve ? " " + Ve : ""),
              key: k,
            },
            createElement(
              "div",
              {
                className: "csp-text",
              },
              createElement(
                "span",
                {
                  className: "csp-lab",
                },
                k,
              ),
              pe
                ? createElement(
                    "span",
                    {
                      className: "csp-note",
                    },
                    pe,
                  )
                : null,
            ),
            oe,
          ),
        Ze = (k, oe, ...pe) =>
          createElement(
            "section",
            {
              className: "csp-card",
            },
            createElement(
              "header",
              {
                className: "csp-head",
              },
              createElement("h3", null, k),
              oe
                ? createElement(
                    "p",
                    {
                      className: "csp-desc",
                    },
                    oe,
                  )
                : null,
            ),
            ...pe,
          ),
        Ye = (k, oe, pe, ee, Fe) =>
          De(
            k,
            createElement(ze, {
              label: k,
              value: oe,
              options: pe,
              onPick: ee,
            }),
            Fe,
            "csp-row-choice",
          ),
        we = (k, oe, pe, ee) =>
          De(
            k,
            createElement("button", {
              type: "button",
              role: "switch",
              "aria-checked": oe,
              "aria-label": k,
              className: "csp-switch",
              onClick: () => pe(!oe),
            }),
            ee,
          ),
        Me = (k) =>
          k.map(([oe, pe]) => ({
            value: oe,
            label: tr(pe),
          })),
        Ue = {
          cseMode: tr("自适应随负载调节。品质优先保留完整动效。性能保留首页入场，减少装饰动效和后台任务占用。关闭后新任务直接按帧执行。"),
          historyLayout: tr("自适应在消息行达到 80 条时启用，仅优化符合条件的历史消息。"),
        },
        ut = (k) => {
          const oe = readingOptionsByKey.get(k),
            pe = readingValue(oe, Re[k]),
            ee = (Fe) =>
              M(
                {
                  [k]: Fe,
                },
                {
                  remote: !1,
                },
              );
          return typeof oe.value == "boolean"
            ? we(tr(oe.label), pe, ee, Ue[k])
            : Ye(tr(oe.label), pe, Me(oe.choices), ee, Ue[k]);
        },
        Ce = (k) => ({
          value: Re[k] || "",
          onChange: (oe) =>
            M(
              {
                [k]:
                  k === "displayName"
                    ? rawName(oe.target.value)
                    : oe.target.value,
              },
              {
                remote: !1,
              },
            ),
          onBlur: (oe) => {
            M({
              [k]:
                k === "displayName"
                  ? rawName(oe.target.value)
                  : oe.target.value,
            });
          },
        }),
        E = (k, oe) =>
          createElement(
            "p",
            {
              className: "csp-note",
              ...oe,
            },
            k,
          );
      const tabDefs = [
        ["appearance", tr("外观")],
        ["reading", tr("阅读与执行")],
        ["motion", tr("动效工作室")],
        ["performance", tr("性能")],
      ];
      const onTabKey = (event, index) => {
        if (event.defaultPrevented || isComposing(event) || event.altKey || event.ctrlKey || event.metaKey || event.shiftKey || !arrowKeys.has(event.key)) return;
        event.preventDefault();
        const size = tabDefs.length;
        let next = index;
        if (event.key === "Home") next = 0;
        else if (event.key === "End") next = size - 1;
        else if (event.key === "ArrowLeft" || event.key === "ArrowUp") next = (index - 1 + size) % size;
        else if (event.key === "ArrowRight" || event.key === "ArrowDown") next = (index + 1) % size;
        setTab(tabDefs[next][0]);
        event.currentTarget.parentElement.querySelectorAll('button[role="tab"]')[next]?.focus();
      };
      const tabPanels = {
        appearance: createElement(
          React.Fragment,
          null,
          Ze(
            tr("外观"),
            tr("只改界面，立即生效。"),
            De(
              tr("称呼"),
              createElement("input", {
                className: "csp-field",
                type: "text",
                maxLength: 24,
                "aria-label": tr("称呼"),
                placeholder: tr("例如：小明"),
                ...Ce("displayName"),
              }),
              tr("首页问候使用；留空称「开发者」。"),
            ),
            Ye(
              tr("聊天字体"),
              Re.chatFont,
              Me([
                ["default", tr("默认")],
                ["serif", tr("衬线")],
                ["sans", tr("无衬线")],
                ["system", tr("系统")],
                ["readable", tr("易读")],
              ]),
              (k) =>
                M({
                  chatFont: k,
                }),
            ),
            we(tr("首页快捷胶囊"), Re.homeChips !== !1, (k) =>
              M({
                homeChips: k,
              }),
            ),
            we(tr("回复末尾的星标"), Re.replySpark !== !1, (k) =>
              M({
                replySpark: k,
              }),
            ),
            we(
              tr("界面表面渐变"),
              Re.surfaceGradient !== !1,
              (k) =>
                M({
                  surfaceGradient: k,
                }),
              tr("为输入框、设置弹窗、用量卡片、菜单与胶囊叠加柔和光泽渐变；关闭后保持纯色纸面质感。"),
            ),
          ),
          Ze(
            tr("用量热力图"),
            tr("控制已删除会话的统计保留方式，或一键清空热力图数据。"),
            we(
              tr("删除会话时保留热力图用量"),
              Re.retainDeletedUsage === !0,
              (k) =>
                M({
                  retainDeletedUsage: k,
                }),
              tr("关闭时（默认），删除会话会同步从热力图移除其 Token 用量与会话记录；开启后则保留历史统计。"),
            ),
            De(
              tr("清除热力图用量记录"),
              clearStage === "confirm"
                ? createElement(
                    "div",
                    { className: "csp-actions", style: { borderTop: 0, padding: 0 } },
                    createElement(
                      "button",
                      {
                        type: "button",
                        className: "csp-btn",
                        "data-cs-usage-clear-confirm": "1",
                        onClick: clearHeatmapUsage,
                      },
                      tr("确认清除"),
                    ),
                    createElement(
                      "button",
                      {
                        type: "button",
                        className: "csp-btn",
                        onClick: () => setClearStage("idle"),
                      },
                      tr("取消"),
                    ),
                  )
                : createElement(
                    "div",
                    { className: "csp-actions", style: { borderTop: 0, padding: 0 } },
                    createElement(
                      "button",
                      {
                        type: "button",
                        className: "csp-btn",
                        "data-cs-usage-clear-btn": "1",
                        onClick: () => setClearStage("confirm"),
                      },
                      tr("一键清除"),
                    ),
                    clearStage === "done"
                      ? E(tr("已清除热力图记录"), { role: "status" })
                      : null,
                  ),
              tr("一键清空热力图中的 Token 用量与会话记录数量，不会删除实际会话。"),
            ),
          ),
        ),
        reading:
          Ze(
            tr("阅读与执行"),
            tr("排版只应用到回复正文。"),
            ...[
              "readingSize",
              "readingDensity",
              "readingWidth",
              "effortSlider",
            ].map(ut),
          ),
        motion:
          createElement(studio.Panel, {
            react: React,
          }),
        performance:
          Ze(tr("性能"), null, ...["cseMode", "historyLayout"].map(ut)),
      };
      return createElement(
        "div",
        {
          className: "csp-wrap",
        },
        createElement(
          "div",
          {
            className: "csp-tabs",
          ref: capsuleRef(),
            role: "tablist",
            "aria-label": tr("Claude 个性化分区"),
          },
          tabDefs.map(([id, label], index) =>
            createElement(
              "button",
              {
                key: id,
                type: "button",
                role: "tab",
                id: "csp-tab-" + id,
                "aria-selected": tab === id,
                "aria-controls": "csp-tabpanel-" + id,
                tabIndex: tab === id ? 0 : -1,
                className: "csp-tab" + (tab === id ? " is-on" : ""),
                onClick: () => setTab(id),
                onKeyDown: (event) => onTabKey(event, index),
              },
              label,
            ),
          ),
        ),
        ...Object.entries(tabPanels).map(([id, content]) =>
          createElement(
            "div",
            {
              key: id,
              id: "csp-tabpanel-" + id,
              role: "tabpanel",
              "aria-labelledby": "csp-tab-" + id,
              className: "csp-tabpanel",
              hidden: tab !== id,
            },
            content,
          ),
        ),
        i === !1 ? E(tr("宿主设置不可写，偏好保存在此浏览器本地。")) : null,
        F
          ? null
          : E(tr("本地存储不可写：关闭页面后不保证保留。"), {
              role: "status",
            }),
      );
    }
    return host.slots.inject("settings.section", () =>
      host.slots.register(
        {
          name: "settings.section",
          id: "claude-suite",
          order: 30,
          label: () =>
            /^zh/i.test(document.documentElement.lang || navigator.language)
              ? "Claude 个性化"
              : "Claude personalization",
          inject: () => ({}),
        },
        at,
      ),
    );
  }
  return {
    validPersonaFields,
    installClaudePersona,
  };
}
