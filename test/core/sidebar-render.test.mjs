import common from "../../src/engine/common.js";
import test from "node:test";
import assert from "node:assert/strict";
import init from "../../src/sidebar/components.js";
import storage from "../../src/sidebar/storage.js";

const select = (value) => (selector) => selector(value);
function sidebar(view = "time", archiveFilter = "hide") {
  const state = [],
    events = [],
    effects = [],
    published = [];
  let cursor = 0;
  const React = {
    createElement: (type, props, ...children) => ({ type, props: props || {}, children }),
    useMemo: (fn) => fn(),
    useId: () => "sidebar",
    useSyncExternalStore: (_, read) => read(),
    useState(initial) {
      const i = cursor++;
      if (!(i in state)) state[i] = typeof initial === "function" ? initial() : initial;
      return [state[i], (value) => (state[i] = typeof value === "function" ? value(state[i]) : value)];
    },
    useRef: (current) => React.useState({ current })[0],
    useEffect: (fn) => effects.push(fn),
    useLayoutEffect: (fn) => effects.push(fn),
  };
  const listeners = new Map();
  const target = {
    addEventListener(name, fn) {
      if (!listeners.has(name)) listeners.set(name, new Set());
      listeners.get(name).add(fn);
    },
    removeEventListener(name, fn) {
      listeners.get(name).delete(fn);
    },
  };
  const env = {
    innerWidth: 1000,
    innerHeight: 700,
    ...target,
    document: {
      ...target,
      querySelector: () => null,
      documentElement: { getAttribute: () => "" },
      querySelectorAll: () => [],
      visibilityState: "visible",
    },
    localStorage: { getItem: () => JSON.stringify({ view, archiveFilter }) },
  };
  const store = { getSnapshot: () => null };
  const { CodexSidebar } = init(
    { blocked: () => false, subscribe: () => () => {} },
    common(),
    {},
    {},
    { isComposing: (e) => e.isComposing },
    {},
    { projectUsageRow: (_, id) => id },
    {},
    storage(),
  ).createSidebarComponents(React, {
    getSessions: () => ({
      using: (id, _, fn) =>
        fn({ binding: { session: { rename: (value) => events.push(["rename", value]) } } }),
    }),
    env,
    media: { subscribe: () => () => {}, matches: () => false },
    domBus: { subscribe: () => () => {} },
    cssCompute: { motionScale: () => 1 },
    cse: {
      style: {
        attribute: (n, k, v) => n.setAttribute(k, v),
        property: (n, k, v) => n.style.setProperty(k, v),
      },
    },
    usageStore: { publishRows: (rows) => published.push(rows) },
    icons: { panelGlyph: () => null, glyph: () => null, opticalIcon: () => null },
    workspaceRequest: store,
    deleteSource: store,
  });
  const byId = {
    a: { title: "Alpha" },
    b: { title: "Beta" },
    c: { title: "Old" },
    d: { blank: true },
    e: { origin: "subagent" },
    side: { origin: "side", title: "Side conversation" },
    f: { blank: true, retainedBy: { mainView: 1 } },
  };
  const sessions = { phase: "ready", ids: Object.keys(byId), byId };
  const workspaces = {
    phase: "ready",
    items: [{ id: "p", title: "Project", sessionIds: ["a", "b"] }],
    archivedSessionIds: ["c"],
    pinnedSessionIds: ["a"],
  };
  const props = {
    renderSlot: () => null,
    t: (key) => key,
    actions: {
      deletionStatus: store,
      contextMenuSource: () => null,
      shortcutService: () => null,
      canBatchArchive: () => true,
      canAddWorkspace: () => true,
      canWorkspace: () => true,
      canDelete: () => true,
      canRenameSession: () => true,
      runNativeSessionAction: () => false,
      ...Object.fromEntries(
        [
          "openSession",
          "newSession",
          "toggleSidebar",
          "archiveSession",
          "unarchiveSession",
          "togglePin",
          "setSidebarFace",
          "togglePanel",
          "forkSession",
          "copySessionId",
        ].map((name) => [name, (id) => events.push([name, id])]),
      ),
    },
    useSessions: select(sessions),
    useWorkspaces: select(workspaces),
    useSidebarStatus: select(new Map()),
    usePanels: select([]),
    usePanelInfo: select({}),
    useListNotice: select(null),
    useRowHover: select(false),
    useLegacyMenu: select(false),
    useWorkspaceDirectory: select(false),
  };
  let nodes;
  function render(extra = {}) {
    cursor = effects.length = 0;
    nodes = [];
    function walk(node) {
      if (Array.isArray(node)) node.forEach(walk);
      else if (node?.props) {
        nodes.push(node);
        walk(node.children);
      }
    }
    walk(CodexSidebar({ ...props, ...extra }));
    return nodes[0].props["data-codex-sidebar"];
  }
  const all = (cls) => nodes.filter((n) => n.props.className?.split(" ").includes(cls));
  const button = (title) => nodes.find((n) => n.props.title === title)?.props;
  const titles = () => all("csb-row-title").flatMap((n) => n.children);
  return { render, all, button, titles, events, effects, published, sessions, listeners, env, workspaces };
}
const event = { target: {}, stopPropagation() {} };
test("sidebar filters hidden rows and routes session actions", async () => {
  const s = sidebar();
  assert.equal(s.render(), "expanded");
  assert.deepEqual(s.titles().sort(), ["Alpha", "Beta", "newSession"]);
  s.all("csb-row-text")[0].props.onClick(event);
  await s.button("archiveConversation").onClick(event);
  s.all("csb-new")[0].props.onClick();
  assert.deepEqual(s.events, [
    ["openSession", "a"],
    ["archiveSession", "a"],
    ["newSession", undefined],
  ]);
});
test("rail, drawer and loading state", () => {
  const s = sidebar();
  assert.equal(s.render({ collapsed: true }), "rail");
  s.button("newSession").onClick();
  s.button("searchPlaceholder").onClick();
  assert.deepEqual(
    s.events.map((e) => e[0]),
    ["newSession", "toggleSidebar"],
  );
  s.sessions.phase = "loading";
  assert.equal(s.render({ collapsed: true, drawer: true }), "expanded");
  assert.ok(s.all("csb-skeletons").length);
});
test("search filters and highlights matches, Escape restores rows", () => {
  const s = sidebar("flat");
  s.render();
  s.button("searchPlaceholder").onClick();
  s.render();
  const input = () => s.all("csb-search-input")[0].props;
  input().onChange({ target: { value: "E\0T" } });
  s.render();
  assert.equal(s.titles().length, 1);
  assert.equal(s.titles()[0].children.flat()[1].children[0], "et");
  input().onKeyDown({ ...event, key: "Escape", currentTarget: { value: "ET" } });
  s.render();
  assert.equal(s.titles().length, 3);
});
test("archive-only view restores a conversation", async () => {
  const s = sidebar("projects", "only");
  s.render();
  assert.deepEqual(s.titles(), ["Old"]);
  await s.button("unarchiveConversation").onClick(event);
  assert.deepEqual(s.events, [["unarchiveSession", "c"]]);
});
test("session publication and listener cleanup survive unmount", () => {
  for (const phase of ["ready", "loading"]) {
    const s = sidebar();
    s.sessions.phase = phase;
    s.render();
    const clean = [];
    try {
      for (const effect of s.effects) {
        const fn = effect();
        if (typeof fn === "function") clean.push(fn);
      }
      assert.deepEqual(s.published, phase === "ready" ? [["a", "b", "c"]] : []);
      for (const name of [
        "pointerdown",
        "focusin",
        "resize",
        "pagehide",
        "blur",
        "dragend",
        "keydown",
        "visibilitychange",
      ]) {
        for (const fn of s.listeners.get(name) || []) fn({ key: "Escape", target: {} });
      }
    } finally {
      clean.reverse().forEach((fn) => fn());
    }
    assert.deepEqual(s.published.at(-1), []);
    assert.ok([...s.listeners.values()].every((set) => set.size === 0));
  }
});
test("session menu positions above the trigger, supports keyboard focus and dispatches only the chosen action", async () => {
  const s = sidebar();
  const trigger = { getBoundingClientRect: () => ({ right: 1200, top: 620, bottom: 650 }) };
  for (const [key, action] of Object.entries({
    pin: "togglePin",
    copy: "copySessionId",
    fork: "forkSession",
    archive: "archiveSession",
    rename: "rename",
  })) {
    s.render();
    s.button("moreActions").onClick({ ...event, currentTarget: trigger });
    s.render();
    const menu = s.all("csb-menu-up")[0].props;
    assert.equal(menu.style.left, "992px");
    let focus;
    const items = s
      .all("csb-menu-item")
      .map(({ props }) => ({
        getClientRects: () => [{}],
        closest: () => null,
        focus: () => (focus = props.key),
      }));
    menu.ref.current = { querySelectorAll: () => items };
    for (const [key, expected] of [
      ["Home", "pin"],
      ["End", "archive"],
      ["ArrowDown", "pin"],
    ]) {
      menu.onKeyDown({ ...event, key, preventDefault() {} });
      assert.equal(focus, expected);
    }
    s.all("csb-menu-item")
      .find((n) => n.props.key === key)
      .props.onClick();
    s.render();
    assert.equal(s.all("csb-menu").length, 0);
    if (key === "rename") {
      const input = () => s.all("csb-rename-input")[0].props;
      input().onChange({ target: { value: " New title " } });
      s.render();
      input().onKeyDown({ ...event, key: "Enter", preventDefault() {} });
      await new Promise((resolve) => setImmediate(resolve));
      s.render();
      assert.equal(s.all("csb-rename-input").length, 0);
    }
    assert.deepEqual(s.events.at(-1), [action, key === "rename" ? "New title" : "a"]);
  }
});
test("pin reordering and drag offsets account for unequal row heights", () => {
  const { pinDragTarget, pinDragShifts, movePinned, mergePinOrder } = storage();
  const rows = [
    { id: "a", top: 0, height: 30 },
    { id: "b", top: 34, height: 40 },
    { id: "c", top: 78, height: 50 },
  ];
  const target = pinDragTarget(rows, "a", 125);
  assert.deepEqual(target, { id: "c", after: true });
  assert.deepEqual(
    [...pinDragShifts(rows, "a", target, 4)],
    [
      ["b", -34],
      ["c", -34],
    ],
  );
  assert.deepEqual(pinDragTarget(rows, "c", 3), { id: "a", after: false });
  assert.equal(pinDragTarget(rows, "x", 3), null);
  assert.deepEqual(movePinned(["a", "b", "c"], "a", "c", true), ["b", "c", "a"]);
  assert.deepEqual(mergePinOrder(["a", "b", "c"], ["c", "a", "a", "d"]), ["b", "c", "a"]);
});
test("drag preview shifts siblings, commits order and releases drag attributes", () => {
  const s = sidebar();
  s.workspaces.pinnedSessionIds = ["a", "b"];
  s.render();
  const list = s.all("csb-list")[0].props;
  function element() {
    const data = new Map();
    return {
      data,
      setAttribute: (k, v) => data.set(k, v),
      removeAttribute: (k) => data.delete(k),
      style: { removeProperty: (k) => data.delete(k), setProperty: (k, v) => data.set(k, v) },
    };
  }
  const children = ["a", "b"].map((id, i) => {
    const row = element();
    return {
      ...element(),
      row,
      offsetTop: 40 * i,
      offsetHeight: 38,
      getAttribute: () => id,
      querySelector: () => row,
    };
  });
  const container = (list.ref.current = {
    ...element(),
    children,
    scrollTop: 0,
    getBoundingClientRect: () => ({ top: 0, bottom: 320 }),
  });
  let frame;
  s.env.requestAnimationFrame = (fn) => ((frame = fn), 1);
  const drag = {
    ...event,
    preventDefault() {},
    clientY: 70,
    dataTransfer: {
      setData(k, v) {
        this[k] = v;
      },
    },
  };
  const grip = s.all("csb-grip")[0].props;
  grip.onDragStart(drag);
  assert.equal(drag.dataTransfer["application/x-claude-suite-pin"], "a");
  list.onDragOver(drag);
  frame(16);
  assert.equal(children[1].row.data.get("--csb-drag-shift"), "-40px");
  list.onDrop(drag);
  grip.onDragEnd();
  assert.equal(container.data.size, 0);
  assert.ok(children.every((n) => !n.row.data.size && !n.data.size));
  s.render();
  assert.deepEqual(s.titles().slice(0, 2), ["Beta", "Alpha"]);
});
test("scroll restoration follows surviving anchors and never persists a search", () => {
  const api = storage();
  let raw;
  const env = { sessionStorage: { setItem: (_, v) => (raw = v), getItem: () => raw } };
  const list = {
    clientHeight: 80,
    scrollHeight: 350,
    scrollTop: 42,
    children: ["a", "b", "c"].map((id, i) => ({
      hasAttribute: () => true,
      getAttribute: () => id,
      offsetTop: 40 * i,
      offsetHeight: 40,
    })),
  };
  const record = api.captureSidebarScroll(list),
    memory = new Map();
  for (const search of [true, false])
    api.rememberScroll(memory, api.scrollViewKey("time", "all", "show", search), record);
  api.saveScrollMemory(memory, env);
  const saved = api.readScrollMemory(env);
  assert.equal(saved.size, 1);
  list.children.splice(1, 1);
  list.children[1].offsetTop += 30;
  api.restoreSidebarScroll(list, [...saved.values()][0]);
  assert.equal(list.scrollTop, 72);
  assert.equal(api.captureSidebarScroll(null), null);
  assert.equal(api.restoreSidebarScroll(null, record), false);
});
test("rail preview excludes archived sessions and restores focus on Escape", () => {
  const s = sidebar();
  const rail = () => s.render({ collapsed: true });
  rail();
  let focused = false;
  s.button("recentSessions").ref.current = {
    focus() {
      focused = true;
    },
    getBoundingClientRect: () => ({ left: 10, right: 50, top: 20, bottom: 60 }),
  };
  for (const close of ["escape", "button", "open"]) {
    s.button("recentSessions").onClick({ detail: 0 });
    rail();
    const recent = s.all("csb-v2-recent-row");
    assert.deepEqual(recent.map((n) => n.props.key).sort(), ["a", "b", "f"]);
    if (close === "escape")
      s.all("csb-v2-recent")[0].props.onKeyDown({ ...event, key: "Escape", preventDefault() {} });
    else if (close === "button") s.button("closePreview").onClick();
    else recent[0].props.onClick();
    rail();
    assert.equal(s.all("csb-v2-recent").length, 0);
  }
  assert.ok(focused);
  assert.deepEqual(s.events, [["openSession", "a"]]);
});
test("panel, archive and search controls survive empty snapshots", () => {
  const s = sidebar();
  s.render({
    usePanels: select([{ id: "tools", label: "Tools" }]),
    usePanelInfo: select({ activePanelId: "tools" }),
  });
  s.button("Tools").onClick();
  assert.deepEqual(s.events[0], ["togglePanel", "tools"]);
  for (const shown of [true, false]) {
    s.all("csb-archive-toggle")[0].props.onClick();
    s.render();
    assert.equal(s.titles().includes("Old"), shown);
  }
  s.button("searchPlaceholder").onClick();
  s.render();
  const input = () => s.all("csb-search-input")[0].props;
  input().onChange({ target: { value: "missing" } });
  s.render();
  assert.equal(s.all("csb-empty").length, 1);
  s.button("clear").onClick();
  s.render();
  assert.equal(input().value, "");
  s.button("clear").onClick();
  s.sessions.ids = [];
  s.render();
  assert.equal(s.all("csb-empty-state").length, 1);
  s.all("csb-empty-btn")[0].props.onClick();
  assert.equal(s.events.at(-1)[0], "newSession");
});
test("list keyboard navigation clamps at the edges and leaves composition alone", () => {
  const s = sidebar();
  s.render();
  const list = s.all("csb-list")[0].props;
  let focused = null;
  const rows = [0, 1, 2].map((i) => ({
    matches: () => true,
    closest: () => rows[i],
    focus() {
      focused = i;
      s.env.document.activeElement = this;
    },
    getBoundingClientRect: () => ({ top: i * 40 - el.scrollTop, bottom: i * 40 + 40 - el.scrollTop }),
  }));
  const el = (list.ref.current = {
    scrollTop: 0,
    querySelectorAll: () => rows,
    contains: () => true,
    getBoundingClientRect: () => ({ top: 0, bottom: 80 }),
  });
  for (const [key, expected] of [
    ["ArrowDown", 0],
    ["End", 2],
    ["ArrowDown", 2],
    ["ArrowUp", 1],
    ["Home", 0],
    ["ArrowUp", 0],
    ["Space", 0],
  ]) {
    list.onKeyDown({ ...event, key, target: rows[0], preventDefault() {} });
    assert.equal(focused, expected);
  }
  assert.equal(el.scrollTop, 0);
  list.onKeyDown({ isComposing: true, key: "End", target: rows[0] });
  assert.equal(focused, 0);
});
test("sidebar preferences recover corrupt data and preserve manual order without duplicates", () => {
  let raw = "bad";
  const api = storage(),
    env = { localStorage: { getItem: () => raw, setItem: (_, s) => (raw = s) } };
  assert.equal(api.readSidebarPrefs(env).view, "projects");
  api.saveSidebarPrefs("tree", ["a", null, "a", "b"], "compact", env, {
    archiveFilter: "show",
    orderBy: "manual",
    manualOrder: ["c", "b"],
  });
  assert.deepEqual(api.readSidebarPrefs(env), {
    view: "tree",
    density: "compact",
    archiveFilter: "show",
    orderBy: "manual",
    order: ["a", "b"],
    manualOrder: ["c", "b"],
  });
  for (const [left, top, side] of [
    [0, 0, "right"],
    [400, 0, "left"],
    [150, 0, "below"],
    [150, 350, "above"],
  ]) {
    const box = api.sidebarPlacement({ left, top, right: left + 40, bottom: top + 40 }, 300, 150, 500, 500);
    assert.equal(box.side, side);
    assert.ok(box.x >= 8 && box.x + box.width <= 492 && box.y >= 8 && box.y + box.height <= 492);
  }
});
test("pending interactions, blanks, running and retained sessions cannot be bulk archived or deleted", () => {
  const api = storage(),
    base = { id: "a", isPinned: false, isArchived: false, statusKind: "idle" };
  for (const [status, expected] of [
    [{ running: true }, "running"],
    [{ running: false }, "idle"],
    [{ completionUnread: true }, "unread"],
    [{ completionUnread: true, completionFailed: true }, "failed"],
    [{}, "unknown"],
    ...["approval", "question", "plan-review", "other"].map((kind, i) => [
      { pendingInteraction: { kind } },
      ["approval", "question", "plan", "pending"][i],
    ]),
  ]) {
    const result = api.resolveSidebarStatus({}, new Map([["a", status]]), "a", false);
    assert.equal(result.kind, expected);
    for (const kind of ["archive", "delete"]) {
      assert.equal(
        api.canBatch({ ...base, statusKind: result.kind, running: result.running }, kind, "b"),
        ["idle", "unread", "failed"].includes(expected),
      );
      assert.equal(api.canBatch(base, kind, "a"), false);
    }
  }
  for (const action of ["pin", "unpin", "restore", "archive", "delete", "invalid"]) {
    assert.equal(api.canBatch({ ...base, blank: true }, action), false);
    assert.equal(api.canBatch(base, action), ["pin", "archive", "delete"].includes(action));
  }
  const selected = new Set(["a", "b", "c"]),
    visible = new Map([
      ["a", base],
      ["b", { blank: true }],
    ]);
  assert.deepEqual([...api.pruneSidebarSelection(selected, visible)], ["a"]);
});
test("independent workspaces keep nested folders visible on collapse", () => {
  const s = sidebar("projects");
  s.workspaces.items[0].path = "C:/Root";
  s.workspaces.items.push({ workspaceId: "child", path: "c:/root/sub", title: "Sub", sessionIds: ["b"] });
  s.render();
  s.button("C:/Root").onClick();
  s.render();
  assert.ok(s.titles().includes("Beta"));
});
test("tree folding hides nested rows and filtering limits the workspace", () => {
  const s = sidebar("tree");
  s.workspaces.items[0].path = "C:/Root";
  s.workspaces.items.push({ id: "child", path: "c:/root/sub", title: "Sub", sessionIds: ["b"] });
  s.render();
  const toggle = () => s.button("C:/Root");
  assert.ok(s.titles().includes("Beta"));
  toggle().onClick();
  s.render();
  assert.ok(!s.titles().includes("Beta"));
  toggle().onClick();
  s.render();
  s.all("csb-workspace-select")[0].props.onChange({ target: { value: "workspace:child" } });
  s.render();
  assert.deepEqual(s.titles(), ["Beta"]);
  s.workspaces.items.pop();
  s.render();
  assert.ok(s.titles().includes("Alpha"));
});
test("rejected transfers never create drag previews", () => {
  const s = sidebar();
  s.render();
  const grip = s.all("csb-grip")[0].props;
  for (const dataTransfer of [
    null,
    {
      setData() {
        throw Error("rejected");
      },
    },
  ]) {
    let cancelled = false;
    grip.onDragStart({
      dataTransfer,
      preventDefault() {
        cancelled = true;
      },
    });
    assert.ok(cancelled);
    grip.onDragEnd();
  }
  const list = s.all("csb-list")[0].props;
  list.onDragOver({});
  list.onDrop({});
  list.onDragLeave({ relatedTarget: null });
  assert.deepEqual(s.events, []);
});

test("collapsed rail preview distinguishes pinned rows from ordinary recent rows", () => {
  const s = sidebar();
  s.workspaces.pinnedSessionIds = ["a"];
  s.render({ collapsed: true, drawer: false });
  const trigger = s.all("csb-v2-preview-trigger")[0];
  assert.ok(trigger, "collapsed rail renders recent preview trigger");
  trigger.props.ref.current = { getBoundingClientRect: () => ({ left: 0, top: 40, right: 44, bottom: 72, width: 44, height: 32 }) };
  trigger.props.onClick({ detail: 1 });
  s.render({ collapsed: true, drawer: false });
  const leads = s.all("csb-v2-recent-lead");
  assert.ok(leads.length >= 2, "renders both pinned and unpinned recent rows");
  assert.ok(leads[0].props.className.includes("is-pin"), "pinned session uses is-pin class");
  assert.ok(leads.slice(1).every((lead) => !lead.props.className.includes("is-pin")), "unpinned sessions must not use is-pin class");
});
