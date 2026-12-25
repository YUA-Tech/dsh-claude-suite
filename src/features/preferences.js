export default function initPreferences(commonModule) {
  const { hasOwn } = commonModule,
    PREF_KEY = "claude-suite-persona",
    READING_OPTIONS = Object.freeze([
      {
        key: "paperTone",
        label: "纸面色温",
        value: "classic",
        choices: [
          ["classic", "经典暖纸"],
          ["parchment", "羊皮纸"],
          ["soft", "护眼柔光"],
        ],
      },
      {
        key: "railHoverPeek",
        label: "侧栏折叠悬停预览",
        value: !0,
        choices: [
          [!0, "开启"],
          [!1, "关闭"],
        ],
      },
      {
        key: "readingDensity",
        label: "阅读密度",
        value: "native",
        choices: [
          ["native", "原有"],
          ["compact", "紧凑"],
          ["comfortable", "舒适"],
          ["spacious", "宽松"],
        ],
      },
      {
        key: "readingSize",
        label: "正文字号",
        value: "normal",
        choices: [
          ["small", "小"],
          ["normal", "标准"],
          ["large", "大"],
        ],
      },
      {
        key: "readingWidth",
        label: "正文行宽",
        value: "native",
        choices: [
          ["native", "原有"],
          ["narrow", "窄"],
          ["normal", "标准"],
          ["wide", "宽"],
        ],
      },
      {
        key: "effortSlider",
        label: "Claude 推理滑块",
        value: !0,
        choices: [
          [!0, "开启"],
          [!1, "关闭"],
        ],
      },
      {
        key: "cseMode",
        label: "CSE 渲染优化",
        value: "auto",
        choices: [
          ["auto", "自适应"],
          ["quality", "品质"],
          ["performance", "性能"],
          ["off", "关闭"],
        ],
      },
      {
        key: "historyLayout",
        label: "长对话离屏优化（实验）",
        value: "auto",
        choices: [
          ["auto", "自适应"],
          [!1, "关闭"],
          [!0, "开启"],
        ],
      },
    ]),
    READING_DEFAULTS = Object.freeze(
      Object.fromEntries(READING_OPTIONS.map((V) => [V.key, V.value])),
    ),
    PREF_DEFAULTS = Object.freeze({
      displayName: "",
      chatFont: "default",
      replySpark: !0,
      homeChips: !0,
      surfaceGradient: !0,
      retainDeletedUsage: !1,
      ...READING_DEFAULTS,
    }),
    READING_ATTRIBUTES = Object.freeze({
      paperTone: "data-claude-paper-tone",
      railHoverPeek: "data-claude-rail-hover-peek",
      readingDensity: "data-claude-reading-density",
      readingSize: "data-claude-reading-size",
      readingWidth: "data-claude-reading-width",
    }),
    CHAT_FONTS = Object.freeze(["serif", "sans", "system", "readable"]),
    J = new Set(CHAT_FONTS);
  function readingValue(option, value) {
    return option.choices.some(([p]) => p === value) ? value : option.value;
  }
  function rawName(value) {
    return String(value || "")
      .replace(/[\u0000-\u001f\u007f<>]/g, " ")
      .slice(0, 24);
  }
  function cleanName(value) {
    return rawName(value).replace(/\s+/g, " ").trim();
  }
  function createPrefsStore(env, cse) {
    let preferences = {
        ...PREF_DEFAULTS,
      },
      volatilePrefs = {},
      hostPrefs = {},
      cacheValid = !1,
      storedPrefs = {};
    const subscribers = new Set();
    function readStorage(u = !1) {
      if (!u && cacheValid) return storedPrefs;
      let t = {};
      try {
        const o = JSON.parse(env.localStorage?.getItem(PREF_KEY) || "null");
        o && typeof o == "object" && !Array.isArray(o) && (t = o);
      } catch {}
      return ((storedPrefs = t), (cacheValid = !0), t);
    }
    function mergePreferences(u) {
      const t = {
          ...hostPrefs,
          ...u,
          ...volatilePrefs,
        },
        o = {
          ...PREF_DEFAULTS,
        };
      for (const y of Object.keys(PREF_DEFAULTS)) hasOwn(t, y) && (o[y] = t[y]);
      for (const y of READING_OPTIONS) o[y.key] = readingValue(y, o[y.key]);
      for (const y of Object.keys(PREF_DEFAULTS))
        typeof PREF_DEFAULTS[y] == "boolean" &&
          typeof o[y] != "boolean" &&
          (o[y] = PREF_DEFAULTS[y]);
      return (
        typeof o.displayName != "string" && (o.displayName = ""),
        J.has(o.chatFont) || (o.chatFont = "default"),
        o
      );
    }
    function read(u = !1) {
      return mergePreferences(readStorage(u));
    }
    function get() {
      return preferences;
    }
    function setHostPrefs(u) {
      hostPrefs =
        u && typeof u == "object"
          ? {
              ...u,
            }
          : {};
    }
    function setVolatilePrefs(u) {
      ((volatilePrefs =
        u && typeof u == "object"
          ? {
              ...u,
            }
          : {}),
        (cacheValid = !1));
    }
    function getVolatilePrefs() {
      return volatilePrefs;
    }
    function invalidateStorage() {
      cacheValid = !1;
    }
    function apply() {
      ((preferences = read(!0)), cse.setMode(preferences.cseMode));
      const u = env.document?.documentElement;
      if (u) {
        (J.has(preferences.chatFont)
          ? cse.style.attribute(u, "data-claude-chat-font", preferences.chatFont)
          : cse.style.removeAttribute(u, "data-claude-chat-font"),
          preferences.replySpark === !1
            ? cse.style.attribute(u, "data-claude-reply-spark", "off")
            : cse.style.removeAttribute(u, "data-claude-reply-spark"),
          preferences.surfaceGradient === !1
            ? cse.style.attribute(u, "data-claude-gradient", "off")
            : cse.style.removeAttribute(u, "data-claude-gradient"));
        for (const [t, o] of Object.entries(READING_ATTRIBUTES))
          preferences[t] === READING_DEFAULTS[t]
            ? cse.style.removeAttribute(u, o)
            : cse.style.attribute(u, o, preferences[t]);
      }
      for (const t of [...subscribers])
        try {
          t(preferences);
        } catch {}
      try {
        env.dispatchEvent?.(new Event("claude-suite:prefs"));
      } catch {}
    }
    function subscribe(u) {
      return (subscribers.add(u), () => subscribers.delete(u));
    }
    function install() {
      return (
        apply(),
        () => {
          const u = env.document?.documentElement;
          if (u) {
            (u.removeAttribute("data-claude-chat-font"),
              u.removeAttribute("data-claude-reply-spark"),
              u.removeAttribute("data-claude-gradient"));
            for (const t of Object.values(READING_ATTRIBUTES))
              u.removeAttribute(t);
          }
          ((hostPrefs = {}), (volatilePrefs = {}), (cacheValid = !1), (storedPrefs = {}));
        }
      );
    }
    return {
      read,
      get,
      apply,
      install,
      subscribe,
      setHostPrefs,
      setVolatilePrefs,
      getVolatilePrefs,
      invalidateStorage,
    };
  }
  return {
    readingValue,
    rawName,
    cleanName,
    createPrefsStore,
    PREF_KEY,
    READING_OPTIONS,
    READING_DEFAULTS,
    PREF_DEFAULTS,
    READING_ATTRIBUTES,
    CHAT_FONTS,
  };
}
