export default function initCopy(commonModule, ledgerModule) {
  const { isZhLocale } = commonModule,
    { serialToMs } = ledgerModule,
    chineseCopy = {
      title: "使用总览",
      range: "统计范围",
      storageWarning: {
        read: "账本读取失败，统计可能不完整。请检查存储权限。",
        write: "账本写入失败。请释放空间后重试。",
        forget: "删除标记写入失败，旧用量可能重新出现。",
        cleared: "本地账本已清空。",
        corrupt: "部分账本记录无法读取，统计可能不完整。",
      },
      ranges: ["全部", "30 天", "7 天"],
      shortRanges: ["全部", "30天", "7天"],
      weekdays: ["日", "一", "二", "三", "四", "五", "六"],
      low: "少",
      high: "多",
      today: "今天",
      selected: "已选中",
      empty: "开始第一个会话后，这里会显示使用记录。",
      usageOnly: "仅有用量记录",
      noSessions: "无会话",
      tokenUnavailable: "Token 未采集",
      noTokens: "所选范围暂无 Token 记录",
      tokenScale: "有记录时按 Token 着色",
      sessionScale: "按会话数着色",
      expand: "展开使用总览",
      collapse: "收起使用总览",
      expandHeatmap: "展开使用热力图",
      collapseHeatmap: "收起使用热力图",
      popupUnavailable: "当前窗口空间不足，无法展开热力图",
      dismissDate: "取消选中日期",
      emptyDate: "当天暂无会话记录",
      untitled: "未命名会话",
      deletedSession: "已删除会话",
      tokensLabel: "Token",
      sessionsLabel: "会话",
      activeLabel: "活跃",
      streakLabel: "连击",
      dayUnit: "天",
      date: new Intl.DateTimeFormat("zh-CN", {
        month: "numeric",
        day: "numeric",
      }),
      monthShort: new Intl.DateTimeFormat("zh-CN", {
        month: "short",
      }),
      dateWithWeekday: new Intl.DateTimeFormat("zh-CN", {
        month: "numeric",
        day: "numeric",
        weekday: "short",
      }),
      sessionCount: (m) => `${m} 个会话`,
      recentDays: (m) => `近 ${m} 天`,
      recentWeeks: (m) => `近 ${m} 周`,
      todayCount: (m) => `今日 ${m}`,
      tokenCoverage: (m, D) =>
        `已采集 ${m}/${D} 个会话（打开会话时按增量记账，历史无法回填）。仅本地统计，不代表账单或剩余额度。`,
      allCount: (m) => `全部 ${m}`,
      weekCount: (m) => `近 7 天 ${m}`,
      messages: (m) => `消息 ${m}`,
      peak: (m) => `高峰 ${m} 时`,
      latest: (m) => `最近 ${m}`,
      activeDays: (m) => `${m} 天有记录`,
      streakDays: (m) => `连击 ${m} 天`,
      streakSince: (m) => `自 ${m} 起`,
      noStreak: "今天和昨天都还没有活跃",
      longest: (m, D, te) => `最长 ${m} 天（${D} 至 ${te}）`,
      more: (m) => `还有 ${m} 个会话`,
      open: (m) => `打开会话 — ${m}`,
      justNow: "刚刚",
      minutesAgo: (m) => `${m} 分钟前`,
      hoursAgo: (m) => `${m} 小时前`,
      daysAgo: (m) => `${m} 天前`,
    },
    englishCopy = {
      title: "Usage overview",
      range: "Date range",
      storageWarning: {
        read: "Cannot read usage. Check storage permissions. Totals may be incomplete.",
        write: "Usage could not be saved. Free space and try again.",
        forget: "Could not save deletion markers. Old counts may return.",
        cleared: "Local usage cleared.",
        corrupt: "Some records are unreadable. Totals may be incomplete.",
      },
      ranges: ["All time", "30 days", "7 days"],
      shortRanges: ["All", "30d", "7d"],
      weekdays: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
      low: "Low",
      high: "High",
      today: "Today",
      selected: "Selected",
      empty: "Usage will appear here after your first session.",
      usageOnly: "Usage only",
      noSessions: "No sessions",
      tokenUnavailable: "Tokens untracked",
      noTokens: "No token usage for this range",
      tokenScale: "Colored by tokens when available",
      sessionScale: "Colored by session count",
      expand: "Expand usage overview",
      collapse: "Collapse usage overview",
      expandHeatmap: "Expand usage heatmap",
      collapseHeatmap: "Collapse usage heatmap",
      popupUnavailable: "Enlarge the window to open the usage heatmap",
      dismissDate: "Clear selected date",
      emptyDate: "No sessions on this date",
      untitled: "Untitled session",
      deletedSession: "Deleted session",
      tokensLabel: "Tokens",
      sessionsLabel: "Sessions",
      activeLabel: "Active",
      streakLabel: "Streak",
      dayUnit: "d",
      date: new Intl.DateTimeFormat("en", {
        month: "short",
        day: "numeric",
      }),
      monthShort: new Intl.DateTimeFormat("en", {
        month: "short",
      }),
      dateWithWeekday: new Intl.DateTimeFormat("en", {
        month: "short",
        day: "numeric",
        weekday: "short",
      }),
      sessionCount: (m) => `${m} ${m === 1 ? "session" : "sessions"}`,
      recentDays: (m) => `Last ${m} days`,
      recentWeeks: (m) => `Last ${m}w`,
      todayCount: (m) => `Today ${m}`,
      tokenCoverage: (m, D) =>
        `Tracked in ${m}/${D} sessions (counted as sessions are opened, with no historical backfill). Local counts only. Billing and remaining quota are unavailable.`,
      allCount: (m) => `All time ${m}`,
      weekCount: (m) => `Last 7 days ${m}`,
      messages: (m) => `${m} messages`,
      peak: (m) => `Peak ${String(m).padStart(2, "0")}:00`,
      latest: (m) => `Latest ${m}`,
      activeDays: (m) => `${m} active ${m === 1 ? "day" : "days"}`,
      streakDays: (m) => `${m}-day streak`,
      streakSince: (m) => `Since ${m}`,
      noStreak: "No activity today or yesterday",
      longest: (m, D, te) =>
        `Longest: ${m} ${m === 1 ? "day" : "days"} (${D} to ${te})`,
      more: (m) => `${m} more ${m === 1 ? "session" : "sessions"}`,
      open: (m) => `Open session — ${m}`,
      justNow: "Just now",
      minutesAgo: (m) => `${m} min ago`,
      hoursAgo: (m) => `${m} hr ago`,
      daysAgo: (m) => `${m} ${m === 1 ? "day" : "days"} ago`,
    },
    usageCopy = (m) => (m ? chineseCopy : englishCopy);
  function bindUsageLocale(env, locale) {
    const namespace = "claudeSuiteUsageCard";
    let I, V;
    if (typeof locale?.register == "function" && typeof locale.bind == "function")
      try {
        ((V = locale.register(namespace, {
          en: {
            language: "en",
          },
          zh: {
            language: "zh",
          },
        })),
          (I = locale.bind(namespace)));
      } catch {}
    return {
      get() {
        try {
          const f = I?.("language");
          if (f === "en" || f === "zh") return usageCopy(f === "zh");
        } catch {}
        return usageCopy(isZhLocale(env));
      },
      subscribe(f) {
        try {
          return locale?.subscribe?.(f);
        } catch {
          return;
        }
      },
      dispose() {
        typeof V == "function" && V();
      },
    };
  }
  function relativeUsageDate(copy, timestamp, now) {
    const I = Math.max(0, now - timestamp);
    return I < 6e4
      ? copy.justNow
      : I < 36e5
        ? copy.minutesAgo(Math.floor(I / 6e4))
        : I < 864e5
          ? copy.hoursAgo(Math.floor(I / 36e5))
          : I < 7 * 864e5
            ? copy.daysAgo(Math.floor(I / 864e5))
            : copy.date.format(timestamp);
  }
  function usageStreakText(m, D) {
    const te = (V) => m.date.format(serialToMs(V)),
      I = D.current > 0 ? m.streakSince(te(D.streakStart)) : m.noStreak;
    return D.longest > 0
      ? I + " · " + m.longest(D.longest, te(D.longestFrom), te(D.longestTo))
      : I;
  }
  return {
    bindUsageLocale,
    relativeUsageDate,
    usageStreakText,
    usageCopy,
  };
}
