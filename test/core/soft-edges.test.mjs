// The settings surface is normalised from what is painted, not from class names:
// the host rebuilds its hashes on every release, and a control that lost its
// selectors must still not show a hard 1px box.

import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";

import initSoftEdges, {
  alphaOf,
  hasHardEdge,
  hasHardFocus,
} from "../../src/features/softEdges.js";

const SOFT = "data-claude-soft";

test("alphaOf reads the three shapes Chromium answers", () => {
  assert.equal(alphaOf("rgb(1, 2, 3)"), 1);
  assert.equal(alphaOf("rgba(1, 2, 3, 0.5)"), 0.5);
  assert.equal(alphaOf("color(srgb 0.2 0.3 0.4 / 0.25)"), 0.25);
  assert.equal(alphaOf("transparent"), 0);
  assert.equal(alphaOf(""), 0);
  assert.equal(alphaOf("lab(50% 40 30)"), 1, "unknown syntax counts as painted");
});

const style = (sides, colors) => ({
  borderTopWidth: sides[0],
  borderRightWidth: sides[1],
  borderBottomWidth: sides[2],
  borderLeftWidth: sides[3],
  borderTopColor: colors[0],
  borderRightColor: colors[1],
  borderBottomColor: colors[2],
  borderLeftColor: colors[3],
});

test("only a four-sided painted edge is a control outline", () => {
  const line = "rgba(0, 0, 0, 0.12)";
  assert.equal(hasHardEdge(style(["1px", "1px", "1px", "1px"], [line, line, line, line])), true);
  assert.equal(hasHardEdge(style(["0px", "1px", "1px", "1px"], [line, line, line, line])), false);
  assert.equal(
    hasHardEdge(style(["1px", "1px", "1px", "1px"], [line, line, "transparent", line])),
    false,
    "a transparent side is not an outline",
  );
  assert.equal(
    hasHardEdge(style(["0.5px", "0.5px", "0.5px", "0.5px"], [line, line, line, line])),
    true,
    "0.5px HiDPI hairline borders count as hard edges",
  );
  assert.equal(
    hasHardEdge({
      ...style(["0.5px", "0.5px", "0.5px", "0.5px"], ["transparent", "transparent", "transparent", "transparent"]),
      boxShadow: "rgba(192, 57, 43, 0.3) 0px 0px 0px 0.5px inset",
    }),
    true,
    "inset zero-blur hairline box-shadow frames (DSH outline buttons) count as hard edges",
  );
  assert.equal(
    hasHardEdge({
      ...style(["0px", "0px", "0px", "0px"], ["transparent", "transparent", "transparent", "transparent"]),
      boxShadow: "rgba(61, 52, 39, 0.08) 0px 1px 3px 0px inset",
    }),
    false,
    "blurred inset groove shadows are not hard edges",
  );
  assert.equal(hasHardEdge(null), false);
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
  selector.split(",").some((part) => matchesCompound(el, part.trim()));

function makeEl({ tag = "DIV", attrs = {}, parent = null, edge = null, rect = null } = {}) {
  const el = {
    nodeType: 1,
    tagName: tag,
    className: attrs.class ?? "",
    parentElement: parent,
    style: edge,
    rect: rect ?? { width: 240, height: 36 },
    getAttribute(name) {
      return name in attrs ? attrs[name] : null;
    },
    setAttribute(name, value) {
      attrs[name] = String(value);
    },
    removeAttribute(name) {
      delete attrs[name];
    },
    hasAttribute(name) {
      return name in attrs;
    },
    querySelector() {
      return null;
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
    getBoundingClientRect() {
      return el.rect;
    },
  };
  return el;
}

const LINE = "rgba(0, 0, 0, 0.12)";
const hard = () => style(["1px", "1px", "1px", "1px"], [LINE, LINE, LINE, LINE]);

function harness(root, children) {
  const state = { scheduled: null, unsubscribed: false };
  const doc = {
    querySelector(selector) {
      return selector.includes("shortcut-modal") ? root : null;
    },
    querySelectorAll: () => [],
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
      return 4;
    },
    cancel() {},
  };
  root.querySelectorAll = () => children;
  const install = initSoftEdges({ MUTATION_CHILD: 1, MUTATION_ATTR: 2 });
  const dispose = install({
    env: {
      document: doc,
      getComputedStyle: (el) => el.style,
    },
    domBus,
    cse,
  });
  return { state, dispose };
}

test("controls and cards are marked, dividers and own surfaces are left alone", () => {
  const root = makeEl({ attrs: { "data-shortcut-modal": "settings" } });
  const input = makeEl({ tag: "INPUT", parent: root, edge: hard() });
  const cube = makeEl({
    parent: root,
    edge: hard(),
    rect: { width: 180, height: 92 },
  });
  const divider = makeEl({
    parent: root,
    edge: style(["0px", "0px", "1px", "0px"], [LINE, LINE, LINE, LINE]),
  });
  const ghost = makeEl({
    parent: root,
    edge: style(["1px", "1px", "1px", "1px"], ["transparent", LINE, LINE, LINE]),
  });
  const own = makeEl({
    parent: makeEl({ attrs: { class: "cs-studio" }, parent: root }),
    edge: hard(),
  });
  const { state } = harness(root, [input, cube, divider, ghost, own]);
  state.scheduled();
  assert.equal(input.getAttribute(SOFT), "control");
  assert.equal(cube.getAttribute(SOFT), "card");
  assert.equal(divider.hasAttribute(SOFT), false, "a one-sided line is structure");
  assert.equal(ghost.hasAttribute(SOFT), false);
  assert.equal(own.hasAttribute(SOFT), false, "the suite's own surfaces keep their look");
});

test("a shell marks once and its inner fields stay unmarked", () => {
  const root = makeEl({ attrs: { "data-shortcut-modal": "settings" } });
  const shell = makeEl({ parent: root, edge: hard() });
  const inner = makeEl({ tag: "INPUT", parent: shell, edge: hard() });
  const { state } = harness(root, [shell, inner]);
  state.scheduled();
  assert.equal(shell.getAttribute(SOFT), "control");
  assert.equal(inner.hasAttribute(SOFT), false, "the shell paints the surface once");
  state.scheduled();
  assert.equal(shell.getAttribute(SOFT), "control", "marks are sticky");
});

test("an already marked element is never re-evaluated", () => {
  const root = makeEl({ attrs: { "data-shortcut-modal": "settings" } });
  const marked = makeEl({
    parent: root,
    edge: style(["0px", "0px", "0px", "0px"], [LINE, LINE, LINE, LINE]),
    attrs: { [SOFT]: "card" },
  });
  const { state } = harness(root, [marked]);
  state.scheduled();
  assert.equal(marked.getAttribute(SOFT), "card", "the CSS that answers a mark is what removed the border");
});

test("a zero-size box is not marked", () => {
  const root = makeEl({ attrs: { "data-shortcut-modal": "settings" } });
  const hidden = makeEl({ parent: root, edge: hard(), rect: { width: 0, height: 0 } });
  const { state } = harness(root, [hidden]);
  state.scheduled();
  assert.equal(hidden.hasAttribute(SOFT), false);
});

test("the modal is followed and the subscription is released", () => {
  const root = makeEl({ attrs: { "data-shortcut-modal": "settings" } });
  const { state, dispose } = harness(root, []);
  assert.equal(state.filter({ type: "childList", target: root, addedNodes: [] }), true);
  assert.equal(
    state.filter({ type: "childList", target: makeEl({}), addedNodes: [makeEl({})] }),
    false,
  );
  dispose();
  assert.equal(state.unsubscribed, true);
});

test("hasHardFocus detects hard outlines and zero-blur rings while allowing 3-layer soft shadows", () => {
  assert.equal(
    hasHardFocus({ outlineStyle: "solid", outlineWidth: "2px", outlineColor: "rgb(182, 93, 64)" }),
    true,
  );
  assert.equal(
    hasHardFocus({
      outlineStyle: "none",
      outlineWidth: "0px",
      outlineColor: "transparent",
      boxShadow: "0px 0px 0px 1px rgba(148, 99, 77, 0.24)",
    }),
    true,
  );
  assert.equal(
    hasHardFocus({
      outlineStyle: "none",
      outlineWidth: "0px",
      outlineColor: "transparent",
      boxShadow:
        "0 0 5px 1px rgba(182,93,64,.24), 0 6px 18px -3px rgba(182,93,64,.16), 0 18px 42px -10px rgba(61,52,39,.14)",
    }),
    false,
  );
  assert.equal(hasHardFocus(null), false);
});

test("real-time focusin stamps soft-focus and soft-edge marks and cleans up on dispose", () => {
  const listeners = new Map();
  const card = makeEl({
    attrs: { "data-composer-card": "" },
    edge: {
      ...hard(),
      outlineStyle: "none",
      outlineWidth: "0px",
      outlineColor: "transparent",
      boxShadow: "0 0 0 1px rgba(148, 99, 77, 0.24)",
    },
    rect: { width: 720, height: 112 },
  });
  const editor = makeEl({
    attrs: { "data-composer-input": "" },
    parent: card,
    edge: {
      outlineStyle: "none",
      outlineWidth: "0px",
      outlineColor: "transparent",
      boxShadow: "none",
    },
  });
  const doc = {
    querySelector: () => null,
    querySelectorAll: (sel) => (sel.includes("data-composer-card") ? [card] : []),
    addEventListener(type, fn, capture) {
      listeners.set(type, { fn, capture });
    },
    removeEventListener(type, fn) {
      if (listeners.get(type)?.fn === fn) listeners.delete(type);
    },
  };
  const install = initSoftEdges({ MUTATION_CHILD: 1, MUTATION_ATTR: 2 });
  const dispose = install({
    env: { document: doc, getComputedStyle: (el) => el.style },
    domBus: { subscribe: () => () => {}, mutationElement: (r) => r.target },
    cse: { schedule: () => 0, cancel() {} },
  });
  assert.equal(listeners.get("focusin")?.capture, true);
  listeners.get("focusin").fn({ target: editor });
  assert.equal(card.getAttribute("data-claude-soft-focus"), "card");
  assert.equal(card.getAttribute(SOFT), "card");
  dispose();
  assert.equal(listeners.has("focusin"), false);
});

test("normal-mode stylesheets keep no hard focus outlines or zero-blur composer focus rings", () => {
  const stripContrastBlocks = (css) => {
    let out = "";
    const noComments = css.replace(/\/\*[^]*?\*\//g, "");
    for (let i = 0; i < noComments.length; i++) {
      if (noComments.startsWith("@media", i)) {
        const brace = noComments.indexOf("{", i);
        const header = brace > i ? noComments.slice(i, brace) : "";
        if (/forced-colors\s*:\s*active|prefers-contrast\s*:\s*more/.test(header)) {
          let depth = 1,
            j = brace + 1;
          for (; j < noComments.length && depth > 0; j++) {
            if (noComments[j] === "{") depth++;
            else if (noComments[j] === "}") depth--;
          }
          i = j - 1;
          continue;
        }
      }
      out += noComments[i];
    }
    return out;
  };
  const cssDirs = [new URL("../../src/css/", import.meta.url), new URL("../../src/", import.meta.url)];
  const offenders = [];
  for (const dir of cssDirs) {
    for (const file of readdirSync(dir)) {
      if (!file.endsWith(".css")) continue;
      const normalCss = stripContrastBlocks(readFileSync(new URL(file, dir), "utf8"));
      for (const m of normalCss.matchAll(/outline\s*:\s*[^;}]*\bsolid\b[^;}]*/gi)) {
        offenders.push(`${file}: ${m[0]}`);
      }
      if (/data-composer-card[^}]*0\s+0\s+0\s+1px/.test(normalCss)) {
        offenders.push(`${file}: zero-blur 1px ring on data-composer-card`);
      }
    }
  }
  assert.deepEqual(offenders, []);
});

test("one dirty surface never re-reads unrelated panels or wakes a hidden page", () => {
  let reads = 0, scheduled, notify, visibility;
  const a = makeEl({attrs:{"data-shortcut-modal":"settings"}});
  const b = makeEl({attrs:{"data-shortcut-modal":"settings"}});
  a.querySelectorAll = () => [];
  b.querySelectorAll = () => { reads++; return []; };
  const doc = {
    querySelectorAll:()=>[a,b],
    addEventListener(name,fn){ if(name==="visibilitychange") visibility=fn },
    removeEventListener(){},
  };
  const dispose=initSoftEdges({MUTATION_CHILD:1,MUTATION_ATTR:2})({
    env:{document:doc,getComputedStyle:()=>({})},
    domBus:{subscribe(_,fn){notify=fn;return ()=>{}}},
    cse:{schedule(fn){scheduled=fn;return 1},cancel(){scheduled=null}},
  });
  scheduled();
  // A fold can publish dozens of records from one turn and a separate
  // unrelated attribute. Neither should invalidate the untouched panel.
  const steps = Array.from({length:50}, () => makeEl({attrs:{"data-chat-flow-kind":"assistant-step"}}));
  notify([{target:a},{target:a},...steps.map(target => ({type:"attributes",target,attributeName:"hidden"})),
    {type:"attributes",target:makeEl({}),attributeName:"aria-expanded"}]);
  scheduled();
  assert.equal(reads,1);
  scheduled=null;
  doc.hidden=true;
  visibility();
  notify([{target:b}]);
  assert.equal(scheduled,null);
  doc.hidden=false;
  visibility();
  scheduled();
  assert.equal(reads,2);
  doc.querySelectorAll=()=>[];
  dispose();
});


test("revealing a folded process member triggers a fresh soft-edge scan", () => {
  const root = makeEl({ attrs: { "data-shortcut-modal": "settings" } });
  const content = makeEl({ parent: root, attrs: { "data-step-process-content": "" } });
  const step = makeEl({
    parent: content,
    attrs: {
      "data-chat-flow-kind": "assistant-step",
      "data-turn-process-member": "",
      hidden: "until-found",
    },
  });
  const { state } = harness(root, [step]);
  assert.equal(
    state.filter({ type: "attributes", attributeName: "hidden", target: step }),
    false,
    "hiding a folded member is metadata, not a reason to scan the hidden subtree",
  );
  step.removeAttribute("hidden");
  assert.equal(
    state.filter({ type: "attributes", attributeName: "hidden", target: step }),
    true,
    "removing hidden reveals a root that was skipped while the fold was closed",
  );
});

test("conversation output file cards are soft-materialised while streaming turns and markdown prose are skipped", () => {
  const step = makeEl({ attrs: { "data-chat-flow-kind": "assistant-step" } });
  const fileCard = makeEl({
    parent: step,
    edge: hard(),
    rect: { width: 320, height: 64 },
  });
  const actionBtn = makeEl({
    tag: "BUTTON",
    parent: fileCard,
    edge: hard(),
    rect: { width: 44, height: 28 },
  });
  const markdown = makeEl({
    attrs: { class: "abc_markdown" },
    parent: step,
  });
  const proseBox = makeEl({
    parent: markdown,
    edge: hard(),
    rect: { width: 200, height: 40 },
  });
  const streamingStep = makeEl({
    attrs: { "data-chat-flow-kind": "assistant-step", "data-streaming": "1" },
  });
  let streamingReads = 0;
  streamingStep.querySelectorAll = () => {
    streamingReads++;
    return [];
  };
  step.querySelectorAll = () => [fileCard, actionBtn, markdown, proseBox];
  let scheduled = null,
    filter = null;
  const doc = {
    querySelector: () => null,
    querySelectorAll: () => [step, streamingStep],
    addEventListener() {},
    removeEventListener() {},
  };
  const dispose = initSoftEdges({ MUTATION_CHILD: 1, MUTATION_ATTR: 2 })({
    env: { document: doc, getComputedStyle: (el) => el.style },
    domBus: {
      subscribe(f) {
        filter = f;
        return () => {};
      },
      mutationElement: (r) => r.target,
    },
    cse: {
      schedule(fn) {
        scheduled = fn;
        return 1;
      },
      cancel() {},
    },
  });
  scheduled();
  assert.equal(fileCard.getAttribute(SOFT), "card");
  assert.equal(actionBtn.getAttribute(SOFT), "control");
  assert.equal(proseBox.hasAttribute(SOFT), false, "markdown prose is left untouched");
  assert.equal(streamingReads, 0, "streaming turns are never scanned");
  assert.equal(filter({ type: "childList", target: streamingStep, addedNodes: [] }), false);
  assert.equal(filter({ type: "attributes", attributeName: "data-streaming", target: streamingStep }), false);
  const visibleStep = makeEl({ attrs: { "data-chat-flow-kind": "assistant-step" } });
  assert.equal(filter({ type: "attributes", attributeName: "data-streaming", target: visibleStep }), true);
  dispose();
});

test("host role=switch controls are never stamped with data-claude-soft during scan or focusin", () => {
  const panel = makeEl({ attrs: { "data-plugin-panel": "1" } });
  const hostSwitch = makeEl({
    tagName: "BUTTON",
    className: "_toggle_switch",
    attrs: { role: "switch", "aria-checked": "false" },
    style: { boxShadow: "inset 0 1px 2.5px rgba(61,52,39,.18), inset 0 0 0 0.5px rgba(61,52,39,.07)" },
    rect: { width: 38, height: 22 },
  });
  hostSwitch.parentElement = panel;
  panel.querySelectorAll = () => [hostSwitch];

  let scheduled = null;
  let onFocusIn = null;
  const doc = {
    querySelector: () => null,
    querySelectorAll: () => [panel],
    addEventListener(type, fn) {
      if (type === "focusin") onFocusIn = fn;
    },
    removeEventListener() {},
  };
  const dispose = initSoftEdges({ MUTATION_CHILD: 1, MUTATION_ATTR: 2 })({
    env: { document: doc, getComputedStyle: (el) => el.style },
    domBus: { subscribe: () => () => {}, mutationElement: (r) => r.target },
    cse: { schedule(fn) { scheduled = fn; return 1; }, cancel() {} },
  });
  scheduled();
  assert.equal(hostSwitch.hasAttribute(SOFT), false, "scan skips role=switch so pill geometry is preserved");
  onFocusIn?.({ target: hostSwitch });
  assert.equal(hostSwitch.hasAttribute(SOFT), false, "focusin never stamps data-claude-soft on role=switch");
  dispose();
});
