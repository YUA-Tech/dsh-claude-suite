// The permission selector carries no machine value — only a localised label —
// so the level has to come out of the text, and an unrelated control whose
// label reads "默认" must never be mistaken for a permission mode. The host also
// clips that label for its ellipsis, which would turn an inherited text-shadow
// into a plate, so the clipping element is found from computed style.

import test from "node:test";
import assert from "node:assert/strict";

import initPermissionGlow, {
  classifyPermissionLabel,
} from "../../src/features/permissionGlow.js";

const ATTR = "data-claude-perm";
const BLEED = "data-claude-perm-bleed";
const SVG_NS = "http://www.w3.org/2000/svg";

test("a high-risk mode wins over any softer keyword in the same label", () => {
  assert.equal(classifyPermissionLabel("完全权限"), "danger");
  assert.equal(classifyPermissionLabel("Full access"), "danger");
  assert.equal(classifyPermissionLabel("danger-full-access"), "danger");
  assert.equal(classifyPermissionLabel("访问模式：完全权限"), "danger");
  assert.equal(classifyPermissionLabel("跳过所有确认"), "danger");
});

test("medium modes glow amber", () => {
  assert.equal(classifyPermissionLabel("工作区内修改（自定义）"), "warn");
  assert.equal(classifyPermissionLabel("自定义"), "warn");
  assert.equal(classifyPermissionLabel("Custom"), "warn");
  assert.equal(classifyPermissionLabel("每次询问"), "warn");
  assert.equal(classifyPermissionLabel("Plan mode"), "warn");
});

test("default and restricted modes stay calm", () => {
  assert.equal(classifyPermissionLabel("工作区内修改"), "safe");
  assert.equal(classifyPermissionLabel("仅可查看"), "safe");
  assert.equal(classifyPermissionLabel("Workspace write"), "safe");
  assert.equal(classifyPermissionLabel("read-only"), "safe");
});

test("ascii keywords match whole tokens only", () => {
  assert.equal(classifyPermissionLabel("Task runner"), null);
  assert.equal(classifyPermissionLabel("Askew"), null);
  assert.equal(classifyPermissionLabel("Planner"), null);
  assert.equal(classifyPermissionLabel("Customary"), null);
  assert.equal(classifyPermissionLabel("Default"), null);
});

test("an unrelated label is not a permission mode", () => {
  assert.equal(classifyPermissionLabel("默认"), null);
  assert.equal(classifyPermissionLabel(""), null);
  assert.equal(classifyPermissionLabel(null), null);
  assert.equal(classifyPermissionLabel("打开配置文件"), null);
});

// --- a DOM small enough to hold, large enough to be honest ------------------

const TOKEN =
  /([a-zA-Z][\w-]*)|\[([\w-]+)(?:([$^~*]?=)(?:"([^"]*)"|'([^']*)'|([^\]]*)))?\]|\.([\w-]+)/g;

function matchesCompound(el, text) {
  TOKEN.lastIndex = 0;
  let hit,
    saw = false;
  while ((hit = TOKEN.exec(text))) {
    saw = true;
    if (hit[1]) {
      if (el.tagName.toLowerCase() !== hit[1].toLowerCase()) return false;
    } else if (hit[2]) {
      const value = el.getAttribute(hit[2]);
      if (value === null) return false;
      const want = hit[4] ?? hit[5] ?? hit[6];
      if (hit[3] === "=" && value !== want) return false;
      if (hit[3] === "^=" && !String(value).startsWith(want)) return false;
      if (hit[3] === "*=" && !String(value).includes(want)) return false;
    } else if (hit[7]) {
      if (!String(el.className || "").split(/\s+/).includes(hit[7])) return false;
    }
  }
  return saw;
}

const matches = (el, selector) =>
  selector === "*" ||
  selector.split(",").some((part) => matchesCompound(el, part.trim()));

const descendants = (el) => {
  const out = [];
  for (const child of el.childNodes ?? []) {
    if (child.nodeType !== 1) continue;
    out.push(child, ...descendants(child));
  }
  return out;
};

function makeEl({
  tag = "DIV",
  attrs = {},
  text = "",
  parent = null,
  children = [],
  namespaceURI = "http://www.w3.org/1999/xhtml",
} = {}) {
  const el = {
    nodeType: 1,
    tagName: tag,
    className: attrs.class ?? "",
    namespaceURI,
    textContent: text,
    parentElement: parent,
    childNodes: text ? [{ nodeType: 3, nodeValue: text }] : [],
    getAttribute(name) {
      return name in attrs ? attrs[name] : null;
    },
    setAttribute(name, value) {
      attrs[name] = String(value);
    },
    hasAttribute(name) {
      return name in attrs;
    },
    removeAttribute(name) {
      delete attrs[name];
    },
    querySelector(selector) {
      return descendants(el).find((node) => matches(node, selector)) ?? null;
    },
    querySelectorAll(selector) {
      return descendants(el).filter((node) => matches(node, selector));
    },
    matches(selector) {
      return matches(el, selector);
    },
    closest(selector) {
      let node = el;
      while (node) {
        if (matches(node, selector)) return node;
        node = node.parentElement;
      }
      return null;
    },
  };
  for (const child of children) {
    child.parentElement = el;
    el.childNodes.push(child);
  }
  return el;
}

function harness(composer, settings, { computed = null } = {}) {
  const state = { scheduled: null, unsubscribed: false, cancelled: 0 };
  const doc = {
    querySelectorAll(selector) {
      if (selector.includes("conversation.input.permission")) return composer;
      if (selector.includes("shortcut-modal")) return settings;
      return [];
    },
  };
  const domBus = {
    subscribe(filter, callback) {
      state.filter = filter;
      state.callback = callback;
      return () => (state.unsubscribed = true);
    },
    mutationElement: (record) => record.target,
  };
  const cse = {
    schedule(fn) {
      state.scheduled = fn;
      return 9;
    },
    cancel() {
      state.cancelled += 1;
    },
  };
  const install = initPermissionGlow({
    MUTATION_CHILD: 1,
    MUTATION_ATTR: 2,
    MUTATION_CHAR: 4,
  });
  const env = { document: doc };
  if (computed) env.getComputedStyle = computed;
  const dispose = install({ env, domBus, cse });
  return { state, dispose };
}

test("the composer trigger is always stamped, unknown labels fall back to safe", () => {
  const slot = makeEl({ attrs: { "data-slot": "conversation.input.permission" } });
  const trigger = makeEl({
    tag: "BUTTON",
    text: "某个新模式",
    parent: slot,
  });
  const { state } = harness([trigger], []);
  state.scheduled();
  assert.equal(trigger.getAttribute(ATTR), "safe");
});

test("a settings selector is stamped only when it names a known mode", () => {
  const modal = makeEl({ attrs: { "data-shortcut-modal": "settings" } });
  const permission = makeEl({
    tag: "BUTTON",
    text: "完全权限",
    parent: modal,
    attrs: { "aria-haspopup": "menu" },
  });
  const font = makeEl({
    tag: "BUTTON",
    text: "默认",
    parent: modal,
    attrs: { "aria-haspopup": "menu" },
  });
  const { state } = harness([], [permission, font]);
  state.scheduled();
  assert.equal(permission.getAttribute(ATTR), "danger");
  assert.equal(font.hasAttribute(ATTR), false, "默认 is a font value, not a mode");
});

test("a label that stops being a mode releases its mark", () => {
  const modal = makeEl({ attrs: { "data-shortcut-modal": "settings" } });
  const anchor = makeEl({
    tag: "BUTTON",
    text: "自定义",
    parent: modal,
    attrs: { "aria-haspopup": "menu" },
  });
  const { state } = harness([], [anchor]);
  state.scheduled();
  assert.equal(anchor.getAttribute(ATTR), "warn");
  anchor.textContent = "打开配置文件";
  state.scheduled();
  assert.equal(anchor.hasAttribute(ATTR), false);
});

test("the scan is scheduled once and released on dispose", () => {
  const slot = makeEl({ attrs: { "data-slot": "conversation.input.permission" } });
  const trigger = makeEl({ tag: "BUTTON", text: "仅可查看", parent: slot });
  const { state, dispose } = harness([trigger], []);
  const first = state.scheduled;
  state.callback([{ type: "childList", target: slot, addedNodes: [] }]);
  assert.equal(state.scheduled, first, "a queued scan is not queued twice");
  dispose();
  assert.equal(state.unsubscribed, true);
  assert.equal(state.cancelled, 1);
  const queued = state.scheduled;
  state.callback([{ type: "childList", target: slot, addedNodes: [] }]);
  assert.equal(state.scheduled, queued, "nothing is queued after dispose");
});

test("the filter follows the slot, the anchors and freshly mounted surfaces", () => {
  const slot = makeEl({ attrs: { "data-slot": "conversation.input.permission" } });
  const trigger = makeEl({ tag: "BUTTON", text: "工作区内修改", parent: slot });
  const modal = makeEl({ attrs: { "data-shortcut-modal": "settings" } });
  const anchor = makeEl({
    tag: "BUTTON",
    text: "工作区内修改",
    parent: modal,
    attrs: { "aria-haspopup": "menu" },
  });
  const { state } = harness([trigger], [anchor]);
  const child = { type: "childList", target: trigger, addedNodes: [] };
  assert.equal(state.filter(child), true);
  const text = { type: "characterData", target: anchor, addedNodes: [] };
  assert.equal(state.filter(text), true);
  const mounted = {
    type: "childList",
    target: modal,
    addedNodes: [makeEl({ attrs: { "data-shortcut-modal": "settings" } })],
  };
  assert.equal(state.filter(mounted), true);
  const elsewhere = {
    type: "childList",
    target: makeEl({}),
    addedNodes: [makeEl({})],
  };
  assert.equal(state.filter(elsewhere), false);
});

// --- the clip that would turn a bloom into a plate -------------------------

const VISIBLE = { overflowX: "visible", overflowY: "visible" };
const HIDDEN = { overflowX: "hidden", overflowY: "hidden" };

const setText = (el, value) => {
  el.textContent = value;
  el.childNodes = value ? [{ nodeType: 3, nodeValue: value }] : [];
};

test("a clipping label is marked, an svg root and an unclipped trigger are not", () => {
  const slot = makeEl({ attrs: { "data-slot": "conversation.input.permission" } });
  const icon = makeEl({
    tag: "svg",
    namespaceURI: SVG_NS,
    attrs: { class: "Sh0Q9G_triggerIcon" },
  });
  const label = makeEl({
    tag: "SPAN",
    attrs: { class: "Sh0Q9G_triggerLabel" },
    text: "完全权限",
  });
  const trigger = makeEl({ tag: "BUTTON", parent: slot, children: [icon, label] });
  const styles = new Map([
    [icon, HIDDEN],
    [label, HIDDEN],
    [trigger, VISIBLE],
    [slot, VISIBLE],
  ]);
  const { state } = harness([trigger], [], {
    computed: (el) => styles.get(el) ?? VISIBLE,
  });
  state.scheduled();
  assert.equal(trigger.getAttribute(ATTR), "danger");
  assert.equal(label.hasAttribute(BLEED), true, "the clipped label is marked");
  assert.equal(icon.hasAttribute(BLEED), false, "an svg root keeps its own clip");
  assert.equal(trigger.hasAttribute(BLEED), false, "an unclipped trigger is left alone");
});

test("a clipping wrapper between the trigger and its text is marked too", () => {
  const slot = makeEl({ attrs: { "data-slot": "conversation.input.permission" } });
  const text = makeEl({ tag: "SPAN", text: "工作区内修改" });
  const wrapper = makeEl({ tag: "SPAN", children: [text] });
  const trigger = makeEl({ tag: "BUTTON", parent: slot, children: [wrapper] });
  const styles = new Map([
    [text, VISIBLE],
    [wrapper, HIDDEN],
    [trigger, VISIBLE],
  ]);
  const { state } = harness([trigger], [], {
    computed: (el) => styles.get(el) ?? VISIBLE,
  });
  state.scheduled();
  assert.equal(wrapper.hasAttribute(BLEED), true);
  assert.equal(text.hasAttribute(BLEED), false, "the text itself does not clip");
  assert.equal(trigger.hasAttribute(BLEED), false);
});

test("the clip mark is released when the label stops being a mode", () => {
  const modal = makeEl({ attrs: { "data-shortcut-modal": "settings" } });
  const label = makeEl({
    tag: "SPAN",
    attrs: { class: "Sh0Q9G_triggerLabel" },
    text: "自定义",
  });
  const anchor = makeEl({
    tag: "BUTTON",
    parent: modal,
    attrs: { "aria-haspopup": "menu" },
    children: [label],
  });
  const styles = new Map([
    [label, HIDDEN],
    [anchor, VISIBLE],
  ]);
  const { state } = harness([], [anchor], {
    computed: (el) => styles.get(el) ?? VISIBLE,
  });
  state.scheduled();
  assert.equal(anchor.getAttribute(ATTR), "warn");
  assert.equal(label.hasAttribute(BLEED), true);
  setText(label, "打开配置文件");
  state.scheduled();
  assert.equal(anchor.hasAttribute(ATTR), false);
  assert.equal(label.hasAttribute(BLEED), false, "the mark goes with the level");
});

test("a mark is dropped when the element stops clipping", () => {
  const slot = makeEl({ attrs: { "data-slot": "conversation.input.permission" } });
  const label = makeEl({
    tag: "SPAN",
    attrs: { class: "Sh0Q9G_triggerLabel" },
    text: "仅可查看",
  });
  const trigger = makeEl({ tag: "BUTTON", parent: slot, children: [label] });
  const styles = new Map([[label, HIDDEN]]);
  const { state } = harness([trigger], [], {
    computed: (el) => styles.get(el) ?? VISIBLE,
  });
  state.scheduled();
  assert.equal(label.hasAttribute(BLEED), true);
  styles.set(label, VISIBLE);
  state.scheduled();
  assert.equal(label.hasAttribute(BLEED), false, "a stale mark does not linger");
});
