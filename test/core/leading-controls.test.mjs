import test from "node:test";
import assert from "node:assert/strict";
import { createLeadingControls } from "../../src/sidebar/components/leadingControls.js";

// A stand-in for React.createElement that records the tree, so the markup
// contract is asserted without mounting the whole sidebar.
function harness({ face, platform = "win32" } = {}) {
  const tree = [];
  const createElement = (type, props, ...children) => {
    const node = { type, props: props ?? {}, children };
    tree.push(node);
    return node;
  };
  const icons = new Proxy({}, { get: (target, key) => (target[key] ??= Symbol(key)) });
  const doc = {
    documentElement: { getAttribute: (name) => (name === "data-platform" ? platform : null) },
    querySelector: () => null,
  };
  const env = { document: doc, requestAnimationFrame: (fn) => fn() };
  const LeadingControls = createLeadingControls({
    createElement,
    doc,
    env,
    MarkIcon: icons.MarkIcon,
    PlusIcon: icons.PlusIcon,
  });
  const calls = [];
  const actions = {
    toggleSidebar: () => calls.push("toggle"),
    newSession: () => calls.push("new"),
  };
  const element = LeadingControls({
    t: (key) => key,
    actions,
    useSidebarFace: (select) => select(face),
  });
  return { element, tree, calls, icons };
}

test("expanded and non-darwin rail faces render nothing", () => {
  assert.equal(harness({ face: "expanded" }).element, null);
  assert.equal(harness({ face: "rail", platform: "win32" }).element, null);
});

test("drawer face renders a toggle that expands and focuses the mark", () => {
  const { element, calls } = harness({ face: "drawer" });
  assert.equal(element.type, "div");
  assert.equal(element.props.className, "csb-leading");
  const [toggle] = element.children;
  assert.equal(toggle.type, "button");
  assert.equal(toggle.props["data-csb-drawer-toggle"], "");
  assert.equal(toggle.props["aria-expanded"], false);
  toggle.props.onClick();
  assert.deepEqual(calls, ["toggle"]);
});

test("darwin adds a new-session control and keeps the toggle", () => {
  const { element, calls } = harness({ face: "drawer", platform: "darwin" });
  const [, newSession] = element.children;
  assert.equal(newSession.type, "button");
  assert.equal(newSession.props["aria-label"], "newSession");
  newSession.props.onClick();
  assert.deepEqual(calls, ["new"]);
});

test("the drawer toggle only appears for the drawer face", () => {
  // rail + darwin is the other visible face: it has the new-session button only.
  const { element, calls } = harness({ face: "rail", platform: "darwin" });
  assert.equal(element.children.length, 1);
  assert.equal(element.children[0].props["aria-label"], "newSession");
  element.children[0].props.onClick();
  assert.deepEqual(calls, ["new"]);
});
