import { ensureLazy } from "../engine/lazy.js";
export default function initGreetings(
  cseModule,
  selectorsModule,
  domBusModule,
  preferencesModule,
) {
  const { MUTATION_CHILD } = cseModule,
    { drainObserverRecords } = domBusModule,
    {
      CHAT_FLOW_SELECTOR,
      HOME_STRUCTURE,
      liveUiFirst,
    } = selectorsModule,
    { cleanName } = preferencesModule,
    defaultHeadline = "探索未至之境",
    placeholders = Object.freeze([
      "创造可能",
      "未来，就在此框中",
      "今天想构建什么？",
      "从一句话开始",
      "说说你的想法",
      "把想法交给 Agent",
      "你来说，我来做",
      "下一个功能，从这里开始",
      "灵感来了就写下",
      "一句话，一个作品",
      "描述你的下一个作品",
      "从想法到现实，就差一句话",
      "写点什么吧",
      "需要个小工具？开口就行",
      "从一个 Bug 说起",
      "让 Agent 替你写代码",
      "别想太多，先写下来",
      "把重复劳动交给 Agent",
      "说清需求，剩下的交给我",
      "想到什么写什么",
      "慢慢说，我在听",
      "想把哪个想法落地？",
    ]),
    placeholderSet = new Set(placeholders),
    hostPrefixes = Object.freeze([
      "描述你想要构建",
      "Describe what you want to build",
      "作りたいもの",
      "Describe lo que quieres construir",
      "Décrivez ce que vous souhaitez construire",
      "Beschreiben Sie, was Sie erstellen möchten",
      "Опишите, что вы хотите построить",
      "Descreva o que você deseja construir",
    ]);
  function pickRandom(p) {
    return p[Math.floor(Math.random() * p.length)];
  }
  function greetingsForHour(p) {
    return p >= 5 && p < 11
      ? [
          "早上好，开发者",
          "开发者，今天开发什么？",
          "早安，开发者",
          "开发者，先从哪个功能开始？",
        ]
      : p >= 11 && p < 13
        ? [
            "中午好，开发者",
            "开发者，上午进展如何？",
            "开发者，忙了一上午，歇会儿",
          ]
        : p >= 13 && p < 18
          ? [
              "下午好，开发者",
              "开发者，今天开发什么？",
              "开发者，午后写点代码",
              "开发者，顺手修个小问题？",
            ]
          : p >= 18 && p < 23
            ? [
                "晚上好，开发者",
                "开发者，今晚开发什么？",
                "开发者，晚饭后写点代码？",
                "开发者，继续手头的项目",
              ]
            : [
                "夜深了，开发者",
                "开发者，注意休息",
                "世界睡了，开发者醒着",
                "夜还长，开发者，慢慢来",
              ];
  }
  function isHostPlaceholder(p) {
    for (let index = 0; index < hostPrefixes.length; index++) if (p.startsWith(hostPrefixes[index])) return !0;
    return !1;
  }
  function installClaudeGreetings({
    locale,
    env,
    cse,
    domBus,
    prefsStore,
    studio,
  }) {
    const doc = env.document;
    if (
      typeof env.MutationObserver != "function" ||
      !doc?.body ||
      typeof doc.querySelector != "function"
    )
      return;
    let titleMotion = null,
      titleAlive = true;
    const titleRoot = doc.documentElement;
    titleRoot.setAttribute?.("data-cs-title-pending", "1");
    ensureLazy().then(
      (chunk) => {
        if (!titleAlive) return;
        titleRoot.removeAttribute("data-cs-title-pending");
        if (typeof chunk?.initHeroTitleMotion == "function")
          try {
            titleMotion = chunk.initHeroTitleMotion()({ env, studio });
            updateGreetings();
          } catch {}
      },
      () => {
        if (titleAlive) titleRoot.removeAttribute("data-cs-title-pending");
      },
    );
    const headlines = new Map(),
      hintsByNode = new Map();
    let s = null,
      h = null,
      a = 0;
    const scheduleUpdate = () => {
        a ||
          (a = cse.schedule(() => {
            ((a = 0), updateGreetings());
          }, "low"));
      },
      observer = new env.MutationObserver(scheduleUpdate);
    function z(b, u) {
      if (b === s && u === h) return;
      (drainObserverRecords(observer, scheduleUpdate),
        observer.disconnect(),
        (s = b || null),
        (h = u || null));
      const t = {
        characterData: !0,
        childList: !0,
        subtree: !0,
      };
      (s && observer.observe(s, t), h && h !== s && observer.observe(h, t));
    }
    const hints = ["What would you like to build?", "Describe a feature", "Start with a bug", "What could we automate?", "Tell me about your idea"];
    function updateGreetings() {
      const zh = /^zh/i.test(doc.documentElement?.lang || env.navigator?.language || "zh");
      const hour = new Date().getHours();
      const greeting = hour < 5 ? "Still up, Developer?" : hour < 12 ? "Good morning, Developer" : hour < 18 ? "Good afternoon, Developer" : "Good evening, Developer";
      for (const d of headlines.keys()) d.isConnected || headlines.delete(d);
      for (const d of hintsByNode.keys()) d.isConnected || hintsByNode.delete(d);
      const b = liveUiFirst(doc, '[class*="titleGroup"] > span'),
        u = b && headlines.get(b),
        t = b?.textContent ?? "";
      if (b && (t.trim() === defaultHeadline || /^Explore (the unknown|uncharted territory|new horizons)$/i.test(t.trim()) || t === u?.text)) {
        const d = cleanName(prefsStore.get().displayName) || (zh ? "开发者" : "Developer"),
          A = t === u?.text && u.zh === zh ? u.pattern : zh ? pickRandom(greetingsForHour(hour)) : greeting,
          R = A.split(zh ? "开发者" : "Developer").join(d);
        headlines.set(b, {
          pattern: A, zh,
          text: R,
          original: t === u?.text ? u.original : t,
        });
        if (R !== t) {
          titleMotion?.revert(b);
          b.textContent = R;
        }
      }
      const o = liveUiFirst(
          doc,
          '[class*="_composerHero"] [data-composer-placeholder]',
        ),
        y = o ? (o.textContent || "").trim() : "",
        x = o && o.closest('[class*="_composerHero"]'),
        L = o && o.closest("[data-composer-card]"),
        l = L && L.querySelector("[data-composer-input]"),
        c = l && l.getAttribute("aria-disabled") === "true";
      const prev = hintsByNode.get(o);
      if (o && x && !c && ((isHostPlaceholder(y) && !placeholderSet.has(y)) || (prev && prev.text === y && prev.zh !== zh))) {
        const d = pickRandom(zh ? placeholders : hints);
        (hintsByNode.set(o, {
          zh, original: prev?.text === y ? prev.original : o.textContent,
          text: d,
        }),
          (o.textContent = d));
      }
      z(b, o);
      if (b) titleMotion?.sync(b);
    }
    const H = domBus.subscribe(
        (b) =>
          domBus.recordClosest(b, CHAT_FLOW_SELECTOR)
            ? !1
            : domBus.changesStructure(b, HOME_STRUCTURE),
        scheduleUpdate,
        MUTATION_CHILD,
      ),
      K = prefsStore.subscribe(scheduleUpdate), unsubscribe = locale?.subscribe?.(scheduleUpdate);
    return (
      updateGreetings(),
      () => {
        titleAlive = false;
        titleRoot.removeAttribute("data-cs-title-pending");
        titleMotion?.dispose();
        titleMotion = null;
        (H(), K(), unsubscribe?.(), observer.disconnect(), (s = h = null), a && cse.cancel(a));
        for (const b of [headlines, hintsByNode]) {
          for (const [u, t] of b)
            u.isConnected &&
              u.textContent === t.text &&
              (u.textContent = t.original);
          b.clear();
        }
      }
    );
  }
  return {
    installClaudeGreetings,
  };
}
