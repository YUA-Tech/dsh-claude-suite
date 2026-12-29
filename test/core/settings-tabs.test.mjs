import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import initPersona from "../../src/features/persona.js";
import initPreferences from "../../src/features/preferences.js";

const persona = readFileSync("src/features/persona.js", "utf8");
const controls = readFileSync("src/css/personaControls.css", "utf8");

const tabs = [
  ["appearance", "外观"],
  ["reading", "阅读与执行"],
  ["motion", "动效工作室"],
  ["performance", "性能"],
];

test("Claude personalization splits its sections into in-page tab panels", () => {
  assert.match(persona, /role: "tablist"/);
  assert.match(persona, /aria-label": tr\("Claude 个性化分区"\)/);
  for (const [id, label] of tabs) {
    assert.ok(persona.includes(`["${id}", tr("${label}")]`), `${id} tab definition`);
    assert.ok(persona.includes(`id: "csp-tabpanel-" + id`), "panels get matching ids");
  }
  assert.match(persona, /aria-selected": tab === id/);
  assert.match(persona, /aria-controls": "csp-tabpanel-" \+ id/);
  assert.match(persona, /role: "tabpanel"/);
  assert.match(persona, /aria-labelledby": "csp-tab-" \+ id/);
  assert.match(persona, /hidden: tab !== id/);
  assert.match(persona, /React\.useState\("appearance"\)/);
});

test("tab switching is local, keyboard accessible, and does not replace the settings page", () => {
  assert.match(persona, /setTab\(tabDefs\[next\]\[0\]\)/);
  assert.match(persona, /querySelectorAll\(\'button\[role="tab"\]\'\)\[next\]\?\.focus\(\)/);
  for (const key of ["Home", "End", "ArrowLeft", "ArrowRight", "ArrowUp", "ArrowDown"]) {
    assert.ok(persona.includes(`event.key === "${key}"`), `tab key ${key}`);
  }
  assert.match(persona, /onClick: \(\) => setTab\(id\)/);
  assert.doesNotMatch(persona, /location\.hash|window\.location|history\.pushState/);
});

test("choice rows use label-above full-width segmented controls like the reference pane", () => {
  assert.match(persona, /"csp-row-choice"/);
  assert.match(controls, /\.csp-row\.csp-row-choice>\.csp-pills\{[^}]*grid-template-columns:repeat\(auto-fit,minmax\(72px,1fr\)\)/);
  assert.match(controls, /\.csp-tabs\{[^}]*display:flex/);
  assert.match(controls, /\.csp-tab\.is-on\{[^}]*background:var\(--claude-selection-fill\)/);
  assert.match(controls, /\.csp-tabpanel\[hidden\]\{display:none\}/);
});

function createPersonaHarness() {
  const slots = [];
  let cursor = 0;
  const createElement = (type, props, ...children) => ({
    type,
    props: props || {},
    children: children.flat(Infinity),
  });
  const React = {
    createElement,
    useState(initial) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = typeof initial === "function" ? initial() : initial;
      return [slots[index], (value) => {
        slots[index] = typeof value === "function" ? value(slots[index]) : value;
      }];
    },
    useEffect() {},
    useRef(value) {
      const index = cursor++;
      if (!(index in slots)) slots[index] = { current: value };
      return slots[index];
    },
  };
  return { React, render(component) { cursor = 0; return component(); } };
}

function createPersonaComponent() {
  const harness = createPersonaHarness();
  const common = {
    isZhLocale: () => true,
    hasOwn: (object, key) => Object.prototype.hasOwnProperty.call(object, key),
    withTimeout: (fn) => Promise.resolve().then(fn),
  };
  const preferences = initPreferences(common);
  let component = null;
  const host = {
    slots: {
      inject: (_name, callback) => callback(),
      register: (_spec, value) => { component = value; return () => {}; },
    },
    locale: { subscribe: () => () => {} },
    get: () => null,
    remote: {},
  };
  const prefsStore = {
    getVolatilePrefs: () => ({}),
    setVolatilePrefs() {},
    setHostPrefs() {},
    apply() {},
  };
  const env = { localStorage: { getItem: () => null, setItem() {} } };
  initPersona({ Panel: function Panel() { return null; } }, common, { isComposing: () => false }, preferences)
    .installClaudePersona(host, harness.React, { env, prefsStore });
  assert.equal(typeof component, "function");
  return { harness, component };
}

test("the real settings component switches tabs and panel visibility without navigation", async () => {
  const { harness, component } = createPersonaComponent();
  const first = harness.render(component);
  const tabs = () => harness.render(component).children.find((node) => node?.props?.role === "tablist").children;
  const panels = () => harness.render(component).children.filter((node) => node?.props?.role === "tabpanel");
  let tablist = tabs();
  assert.deepEqual(tablist.map((tab) => tab.children[0]), ["外观", "阅读与执行", "动效工作室", "性能"]);
  assert.equal(tablist[0].props["aria-selected"], true);
  assert.equal(panels()[0].props.hidden, false);
  assert.equal(panels()[1].props.hidden, true);
  tablist[1].props.onClick();
  tablist = tabs();
  assert.equal(tablist[1].props["aria-selected"], true);
  assert.equal(panels()[0].props.hidden, true);
  assert.equal(panels()[1].props.hidden, false);
  let focused = -1, prevented = false;
  tablist[1].props.onKeyDown({
    key: "ArrowRight", defaultPrevented: false, altKey: false, ctrlKey: false, metaKey: false, shiftKey: false,
    preventDefault() { prevented = true; },
    currentTarget: { parentElement: { querySelectorAll: () => [0, 1, 2, 3].map((index) => ({ focus() { focused = index; } })) } },
  });
  assert.equal(prevented, true);
  assert.equal(focused, 2);
  assert.equal(tabs()[2].props["aria-selected"], true);
  assert.equal(panels()[2].props.hidden, false);
  assert.equal(first.type, "div");
  tabs()[0].props.onClick();
  const find = (node, predicate) => {
    if (!node || typeof node !== "object") return null;
    if (predicate(node)) return node;
    for (const child of node.children || []) {
      const found = find(child, predicate);
      if (found) return found;
    }
    return null;
  };
  const expand = (node) => {
    if (!node || typeof node !== "object") return node;
    if (typeof node.type === "function") return expand(node.type(node.props));
    return { ...node, children: (node.children || []).flatMap(expand) };
  };
  const serif = find(expand(harness.render(component)), (node) => node.props?.role === "radio" && node.children[0] === "衬线");
  assert.ok(serif);
  serif.props.onClick();
  await new Promise((resolve) => setTimeout(resolve, 0));
  const chosen = find(expand(harness.render(component)), (node) => node.props?.role === "radio" && node.props["aria-checked"] === true);
  assert.equal(chosen.children[0], "衬线");
});
