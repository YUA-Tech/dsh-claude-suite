import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import initControls from "../../src/sidebar/controls.js";

function walk(node, out = []) {
  if (!node || typeof node !== "object") return out;
  out.push(node);
  for (const child of node.children || []) walk(child, out);
  return out;
}

test("view options stays inside the sidebar after the section bar stops being a containing block", () => {
  const stateSlots = [];
  const refSlots = [];
  let cursor = 0;
  let setOpen;
  const made = [];
  const React = {
    Fragment: Symbol("fragment"),
    createElement(type, props = {}, ...children) {
      const node = { type, ...(props || {}), children };
      made.push(node);
      return node;
    },
    useRef(initial) {
      const index = cursor++;
      if (!(index in refSlots)) refSlots[index] = { current: initial ?? null };
      return refSlots[index];
    },
    useState(initial) {
      const index = cursor++;
      if (!(index in stateSlots)) stateSlots[index] = initial;
      const set = (value) => {
        stateSlots[index] = typeof value === "function" ? value(stateSlots[index]) : value;
      };
      if (!setOpen) setOpen = set;
      return [stateSlots[index], set];
    },
    useEffect() {},
  };
  const anchor = {
    getBoundingClientRect: () => ({ left: 241, top: 229, right: 267, bottom: 255, width: 26, height: 26 }),
    closest: (selector) => (selector === "nav.csb" ? sidebar : null),
  };
  const sidebar = {
    getBoundingClientRect: () => ({ left: 0, top: 40, right: 278, bottom: 1392, width: 278, height: 1352 }),
  };
  const controls = initControls({ isComposing: () => false }).createSidebarControls(
    React,
    { document: {}, innerWidth: 2560, innerHeight: 1392 },
    { ViewOptionsIcon: () => null },
  );
  const props = {
    t: (key) => key,
    view: "projects",
    order: "manual",
    archive: "hide",
    density: "standard",
    onPick() {},
  };
  const render = () => {
    cursor = 0;
    return controls.ViewOptions(props);
  };
  render();
  const trigger = made.find((node) => node.className?.includes("csb-options-trigger"));
  assert.ok(trigger, "the options trigger is rendered");
  trigger.ref.current = anchor;
  setOpen(true);
  const tree = render();
  const menu = walk(tree).find((node) => node.className === "csb-menu csb-view-options");
  assert.ok(menu, "the opened view options menu is rendered");
  assert.equal(menu.style.left, 8);
  assert.equal(menu.style.width, 262, "the menu fits the sidebar with an 8px inset on both sides");
  assert.equal(menu.style.top, 259, "the menu keeps the anchor's viewport-relative bottom edge");
  assert.ok(menu.style.left + menu.style.width <= 278 - 8);
  const css = readFileSync(new URL("../../src/css/iconMotion.css", import.meta.url), "utf8");
  assert.match(css, /nav\.csb\[data-csb-v2\] \.csb-section-bar \{[^}]*transform: none;/);
  assert.match(css, /\.csb-section-head\.is-searching \.csb-section-bar \{[^}]*transform: translate3d\(-10px, 0, 0\) scale\(\.97\)/);
});
