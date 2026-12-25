export default function initStorage() {
  const PREF_KEY = "claude-suite.sidebar.v2",
    SCROLL_KEY = "claude-suite.sidebar.scroll.v1",
    densities = new Set(["compact", "standard", "comfortable"]),
    views = new Set(["projects", "flat", "time"]),
    archiveFilters = new Set(["hide", "show", "only"]),
    inactiveKinds = new Set(["idle", "unknown", "archived"]),
    J = new Set(["approval", "question", "plan", "pending", "unknown"]),
    statusLabels = Object.freeze({
      approval: "statusApproval",
      question: "statusQuestion",
      plan: "statusPlan",
      pending: "statusPending",
      unread: "statusUnread",
      failed: "statusFailed",
      running: "running",
      archived: "groupArchived",
      unknown: "statusUnknown",
    }),
    EMPTY_SESSION_STATUS = new Map();
  function validDensity(density) {
    return densities.has(density) ? density : "standard";
  }
  function isActiveStatusKind(kind) {
    return !!kind && !inactiveKinds.has(kind);
  }
  function readSidebarPrefs(env = globalThis) {
    let preferences;
    try {
      preferences = JSON.parse(env.localStorage?.getItem(PREF_KEY) || "{}");
    } catch {}
    const readOrder = values => {
      const order = new Set();
      if (Array.isArray(values)) {
        for (const value of values) {
          if (typeof value === "string") order.add(value);
          if (order.size === 10000) break;
        }
      }
      return [...order];
    };
    return {
      view: preferences?.view === "tree" ? "projects" : views.has(preferences?.view) ? preferences.view : "time",
      density: validDensity(preferences?.density),
      order: readOrder(preferences?.order),
      orderBy: preferences?.orderBy === "manual" ? "manual" : "recent",
      archiveFilter: archiveFilters.has(preferences?.archiveFilter) ? preferences.archiveFilter : "hide",
      manualOrder: readOrder(preferences?.manualOrder),
    };
  }
  function saveSidebarPrefs(view, order, density, env = globalThis, options = {}) {
    try {
      const { orderBy, archiveFilter, manualOrder } = options;
      env.localStorage?.setItem(
        PREF_KEY,
        JSON.stringify({
          view,
          order,
          density: validDensity(density),
          orderBy,
          archiveFilter,
          manualOrder,
        }),
      );
    } catch {}
  }
  function sessionPassesArchiveFilter(archived, filter) {
    return filter === "show" || archived === (filter === "only");
  }
  function normalizeWorkspacePath(l) {
    return typeof l != "string" || l === ""
      ? ""
      : (/^[a-z]:|^\\\\/i.test(l)
          ? l.replace(/\\/g, "/").toLowerCase()
          : l
        ).replace(/\/+$/, "") || "/";
  }
  function buildWorkspaceRows(l, c, nested) {
    if (!nested)
      return l.map((xe) => ({
        ...xe,
        depth: 0,
      }));
    const idByPath = new Map(),
      pathById = new Map();
    for (const xe of l) {
      const Te = normalizeWorkspacePath(xe.workspace?.path);
      Te && (pathById.set(xe.id, Te), idByPath.has(Te) || idByPath.set(Te, xe.id));
    }
    const Z = new Map();
    for (const xe of l) {
      let Te = pathById.get(xe.id) || "",
        $e;
      for (; Te.length > 1;) {
        const Qe = Te.lastIndexOf("/");
        if (
          Qe < 0 ||
          ((Te = Te.slice(0, Qe) || "/"), ($e = idByPath.get(Te)), $e !== void 0)
        )
          break;
      }
      const et = Z.get($e);
      et ? et.push(xe) : Z.set($e, [xe]);
    }
    const rows = [];
    const visited = new Set();
    const stack = [{ children: Z.get(undefined) || [], depth: 0, index: 0 }];
    while (stack.length) {
      const frame = stack[stack.length - 1];
      if (frame.index === frame.children.length) {
        stack.pop();
        continue;
      }
      const row = frame.children[frame.index++];
      if (visited.has(row.id)) continue;
      visited.add(row.id);
      rows.push({ ...row, depth: frame.depth });
      const children = Z.get(row.id);
      if (children && !c.has(row.id)) stack.push({ children, depth: frame.depth + 1, index: 0 });
    }
    return rows;
  }
  function visibleSidebarSession(session, sessionId, activeId) {
    return !!session && session.origin !== "subagent" && session.origin !== "side" && (session.blank !== !0 || sessionId === activeId);
  }
  function sidebarSessionTitle(session, translate) {
    if (session.blank === !0) return translate("newSession");
    const title =
      typeof session.title == "string" && session.title.trim() ? session.title : session.displayTitle;
    return typeof title == "string" && title.trim() ? title : translate("untitledSession");
  }
  function resolveSidebarStatus(session, statuses, sessionId, archived) {
    let status;
    try {
      status = statuses?.get?.(sessionId);
    } catch {}
    const running =
      typeof status?.running == "boolean"
        ? status.running
        : typeof session?.running == "boolean"
          ? session.running
          : void 0;
    let kind = "idle";
    if (archived) kind = "archived";
    else if (status?.pendingInteraction && typeof status.pendingInteraction == "object") {
      const T = status.pendingInteraction.kind;
      kind =
        T === "approval"
          ? "approval"
          : T === "question"
            ? "question"
            : T === "plan-review"
              ? "plan"
              : "pending";
    } else
      running === !0
        ? (kind = "running")
        : status?.completionUnread === !0
          ? (kind = status.completionFailed === !0 ? "failed" : "unread")
          : running === void 0 && (kind = "unknown");
    return {
      kind,
      running: running === !0,
    };
  }
  function sidebarStatusLabel(kind) {
    return statusLabels[kind] || "idle";
  }
  function scrollViewKey(view, group, archiveFilter, A) {
    return JSON.stringify([
      views.has(view) ? view : "time",
      String(group || "all"),
      archiveFilter === "only" ? "only" : archiveFilter === "show" || archiveFilter === !0,
      !!A,
    ]);
  }
  function readScrollMemory(env = globalThis) {
    const memory = new Map();
    try {
      const d = JSON.parse(env.sessionStorage?.getItem(SCROLL_KEY) || "[]");
      if (!Array.isArray(d)) return memory;
      for (const A of d.slice(-48)) {
        if (!Array.isArray(A) || typeof A[0] != "string" || A[0].length > 2048)
          continue;
        let R;
        try {
          R = JSON.parse(A[0]);
        } catch {
          continue;
        }
        const Z = A[1];
        if (
          !Array.isArray(R) ||
          R.length !== 4 ||
          !views.has(R[0]) ||
          typeof R[1] != "string" ||
          (typeof R[2] != "boolean" && R[2] !== "only") ||
          R[3] !== !1 ||
          !Z ||
          !Number.isFinite(Z.top) ||
          Z.top < 0
        )
          continue;
        const fe = Array.isArray(Z.anchors)
          ? Z.anchors
              .filter(
                (T) =>
                  T &&
                  typeof T.id == "string" &&
                  T.id.length <= 1024 &&
                  Number.isFinite(T.offset),
              )
              .slice(0, 3)
          : [];
        memory.set(A[0], {
          top: Z.top,
          anchors: fe,
        });
      }
    } catch {}
    return memory;
  }
  function rememberScroll(l, c, d) {
    if (!(!c || !d))
      for (l.delete(c), l.set(c, d); l.size > 48;)
        l.delete(l.keys().next().value);
  }
  function saveScrollMemory(memory, env = globalThis) {
    try {
      const d = [];
      for (const A of memory) A[0].endsWith(",false]") && d.push(A);
      env.sessionStorage?.setItem(SCROLL_KEY, JSON.stringify(d));
    } catch {}
  }
  function captureSidebarScroll(list) {
    if (!list || !list.clientHeight) return null;
    const top = Math.max(0, list.scrollTop),
      d = [];
    for (const T of list.children) T.hasAttribute("data-csb-row") && d.push(T);
    if (!d.length)
      return {
        top,
        anchors: [],
      };
    let A = 0,
      length = d.length;
    for (; A < length;) {
      const T = (A + length) >>> 1,
        xe = d[T];
      xe.offsetTop + xe.offsetHeight <= top ? (A = T + 1) : (length = T);
    }
    const Z = Math.min(A, d.length - 1),
      anchors = [];
    for (const T of [Z, Z + 1, Z - 1]) {
      if (T < 0 || T >= d.length) continue;
      const attribute = d[T].getAttribute("data-csb-row");
      attribute &&
        anchors.push({
          id: attribute,
          offset: d[T].offsetTop - top,
        });
    }
    return {
      top,
      anchors,
    };
  }
  function restoreSidebarScroll(list, record) {
    if (!list || !list.clientHeight) return !1;
    const d = Math.max(0, list.scrollHeight - list.clientHeight);
    let A = record?.top || 0;
    if (record?.anchors?.length) {
      const R = new Map(record.anchors.map((fe) => [fe.id, fe])),
        Z = new Map();
      for (const fe of list.children) {
        const attribute = fe.getAttribute("data-csb-row");
        if ((R.has(attribute) && Z.set(attribute, fe), Z.size === R.size)) break;
      }
      for (const fe of record.anchors) {
        const T = Z.get(fe.id);
        if (T) {
          A = T.offsetTop - fe.offset;
          break;
        }
      }
    }
    return (
      (list.scrollTop = Math.max(0, Math.min(d, Number.isFinite(A) ? A : 0))),
      !0
    );
  }
  function mergePinOrder(order, pinnedIds) {
    const d = [...new Set(order || [])],
      A = new Set(d),
      R = [...new Set(pinnedIds)].filter((fe) => A.has(fe)),
      Z = new Set(R);
    return [...d.filter((fe) => !Z.has(fe)), ...R];
  }
  function movePinned(l, c, d, A) {
    if (c === d || !l.includes(c) || !l.includes(d)) return l;
    const R = l.filter((Z) => Z !== c);
    return (R.splice(R.indexOf(d) + (A ? 1 : 0), 0, c), R);
  }
  function sidebarPlacement(l, c, d, A, R) {
    const Z = Math.max(0, Math.min(c, A - 16)),
      fe = Math.max(0, Math.min(d, R - 16)),
      T = l.right + 8,
      xe = l.left - Z - 8;
    let Te = "right",
      $e = T,
      et = l.top;
    return (
      T + Z > A - 8 &&
        (xe >= 8
          ? ((Te = "left"), ($e = xe))
          : ((Te =
              l.bottom + fe + 8 <= R - 8 || l.top < fe + 8 ? "below" : "above"),
            ($e = l.left),
            (et = Te === "below" ? l.bottom + 8 : l.top - fe - 8))),
      {
        x: Math.max(8, Math.min($e, A - Z - 8)),
        y: Math.max(8, Math.min(et, R - fe - 8)),
        width: Z,
        height: fe,
        side: Te,
      }
    );
  }
  function pinDragTarget(l, c, d) {
    if (!l.length || !l.some((R) => R.id === c) || !Number.isFinite(d))
      return null;
    let A = null;
    for (let index = 0; index < l.length; index++) {
      const Z = l[index];
      if (Z.id !== c && ((A = Z), d < Z.top + Z.height / 2))
        return {
          id: Z.id,
          after: !1,
        };
    }
    return A
      ? {
          id: A.id,
          after: !0,
        }
      : null;
  }
  function pinDragShifts(l, c, d, A) {
    const R = new Map();
    if (!d || !l.length) return R;
    const Z = movePinned(
        l.map((xe) => xe.id),
        c,
        d.id,
        d.after,
      ),
      fe = new Map(l.map((xe) => [xe.id, xe]));
    let T = l[0].top;
    for (const xe of Z) {
      const Te = fe.get(xe);
      (xe !== c && R.set(xe, T - Te.top), (T += Te.height + A));
    }
    return R;
  }
  function workspaceKey(l) {
    const c = l?.workspaceId ?? l?.id;
    return typeof c == "string" && c ? "workspace:" + c : "ungrouped";
  }
  function canBatch(l, c, d) {
    return !l || l.blank
      ? !1
      : c === "pin"
        ? !l.isArchived && !l.isPinned
        : c === "unpin"
          ? !l.isArchived && l.isPinned
          : c === "delete"
            ? !l.running && l.id !== d && !J.has(l.statusKind)
            : c === "archive"
            ? !l.isArchived && !l.running && l.id !== d && !J.has(l.statusKind)
            : c === "restore"
              ? l.isArchived
              : !1;
  }
  function pruneSidebarSelection(l, c) {
    let d = !1;
    for (const R of l) {
      const Z = c.get(R);
      if (!Z || Z.blank) {
        d = !0;
        break;
      }
    }
    if (!d) return l;
    const A = new Set();
    for (const R of l) {
      const Z = c.get(R);
      Z && !Z.blank && A.add(R);
    }
    return A;
  }
  function revealSidebarRow(l, c) {
    if (!l || !c || !l.contains(c)) return;
    const bounds = l.getBoundingClientRect(),
      A = c.getBoundingClientRect();
    let R = bounds.top;
    for (let previousElementSibling = c.previousElementSibling; previousElementSibling; previousElementSibling = previousElementSibling.previousElementSibling) {
      if (!previousElementSibling.hasAttribute("data-csb-motion-key")) continue;
      const fe = previousElementSibling.getBoundingClientRect();
      fe.top <= bounds.top + 1 &&
        fe.bottom > R &&
        (R = Math.min(fe.bottom, bounds.bottom));
      break;
    }
    A.top < R
      ? (l.scrollTop += A.top - R)
      : A.bottom > bounds.bottom && (l.scrollTop += A.bottom - bounds.bottom);
  }
  function buildDragLayoutKey(l) {
    let c = "";
    for (let index = 0; index < l.length; index++) {
      const A = l[index];
      c += "" + A.id;
      const items = A.items;
      for (let Z = 0; Z < items.length; Z++) {
        const fe = items[Z],
          T =
            !fe.blank && !fe.isArchived && isActiveStatusKind(fe.statusKind)
              ? "1"
              : "0";
        c += "" + fe.id + "" + fe.title + "" + fe.workspaceTitle + "" + T;
      }
    }
    return c;
  }
  return {
    validDensity,
    isActiveStatusKind,
    readSidebarPrefs,
    saveSidebarPrefs,
    sessionPassesArchiveFilter,
    buildWorkspaceRows,
    visibleSidebarSession,
    sidebarSessionTitle,
    resolveSidebarStatus,
    sidebarStatusLabel,
    scrollViewKey,
    readScrollMemory,
    rememberScroll,
    saveScrollMemory,
    captureSidebarScroll,
    restoreSidebarScroll,
    mergePinOrder,
    movePinned,
    sidebarPlacement,
    pinDragTarget,
    pinDragShifts,
    workspaceKey,
    canBatch,
    pruneSidebarSelection,
    revealSidebarRow,
    buildDragLayoutKey,
    EMPTY_SESSION_STATUS,
  };
}
