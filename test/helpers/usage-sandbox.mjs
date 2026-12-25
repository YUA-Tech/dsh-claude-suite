import vm from "node:vm";
import { readFileSync } from "node:fs";

const ENTRY = new URL("../generated/client.js", import.meta.url);
const CHUNK = new URL("../../lib/client.lazy.js", import.meta.url);

function createStyle() {
  return {
    m: new Map(),
    setProperty(key, value) {
      this.m.set(key, String(value));
    },
    getPropertyValue(key) {
      return this.m.get(key) || "";
    },
    removeProperty(key) {
      this.m.delete(key);
    },
    getPropertyPriority() {
      return "";
    },
  };
}

function matchSingle(el, selector) {
  let sel = selector.trim();
  if (!sel || sel === "*") return true;
  if (sel.includes(":is(")) {
    const m = sel.match(/^(.*):is\(([^)]+)\)(.*)$/);
    if (m)
      return m[2]
        .split(",")
        .some((part) => matchSingle(el, m[1] + part.trim() + m[3]));
  }
  if (sel.includes(" ")) {
    const parts = sel.split(/\s+/).filter(Boolean);
    const last = parts.pop();
    if (!matchSingle(el, last)) return false;
    let cursor = el.parentElement;
    const direct = parts[parts.length - 1] === ">";
    if (direct) parts.pop();
    const rest = parts.join(" ");
    if (direct) return Boolean(cursor && matchSingle(cursor, rest));
    while (cursor) {
      if (matchSingle(cursor, rest)) return true;
      cursor = cursor.parentElement;
    }
    return false;
  }
  const tag = sel.match(/^([a-zA-Z0-9_-]+)/);
  if (tag && el.tagName !== tag[1].toUpperCase()) return false;
  for (const c of sel.matchAll(/\.([a-zA-Z0-9_-]+)/g))
    if (!el._classes.has(c[1])) return false;
  for (const a of sel.matchAll(
    /\[([^\]=~*^$|]+)(?:([*^$|]?=)"?([^"\]]*)"?)?\]/g,
  )) {
    if (!el._attrs.has(a[1])) return false;
    if (a[2]) {
      const value = el._attrs.get(a[1]);
      if (a[2] === "=" && value !== a[3]) return false;
      if (a[2] === "*=" && !value.includes(a[3])) return false;
      if (a[2] === "$=" && !value.endsWith(a[3])) return false;
    }
  }
  return true;
}

function matchSel(el, selector) {
  if (!selector || el.nodeType !== 1) return false;
  const parts = [];
  for (let i = 0, depth = 0, start = 0; i <= selector.length; i++) {
    if (selector[i] === "(") depth++;
    else if (selector[i] === ")") depth--;
    else if (i === selector.length || (selector[i] === "," && depth === 0)) {
      parts.push(selector.slice(start, i));
      start = i + 1;
    }
  }
  return parts.some((part) => matchSingle(el, part));
}

class El {
  constructor(tag = "DIV") {
    this.nodeType = 1;
    this.tagName = tag.toUpperCase();
    this.parentElement = null;
    this.parentNode = null;
    this.children = [];
    this.childNodes = [];
    this._attrs = new Map();
    this._classes = new Set();
    this._listeners = new Map();
    this._text = "";
    this.dataset = {};
    this.style = createStyle();
    this.isConnected = false;
    this.hidden = false;
    this.inert = false;
    this.tabIndex = 0;
    this.value = "";
    this._rect = { left: 0, top: 0, width: 320, height: 480 };
    this._anims = [];
    this.classList = {
      add: (...names) => names.forEach((name) => this._classes.add(name)),
      remove: (...names) => names.forEach((name) => this._classes.delete(name)),
      contains: (name) => this._classes.has(name),
      toggle: (name, force) =>
        (force === undefined ? !this._classes.has(name) : !!force)
          ? (this._classes.add(name), true)
          : (this._classes.delete(name), false),
    };
  }
  get id() {
    return this.getAttribute("id") || "";
  }
  set id(value) {
    this.setAttribute("id", value);
  }
  get className() {
    return [...this._classes].join(" ");
  }
  set className(value) {
    this._classes = new Set(String(value).split(/\s+/).filter(Boolean));
    // A real element keeps the attribute and the class list in step; the
    // attribute selectors the host anchors use read the attribute.
    this._attrs.set("class", [...this._classes].join(" "));
  }
  get textContent() {
    return this._text;
  }
  set textContent(value) {
    this._text = String(value);
    for (const child of this.children) {
      child.parentElement = child.parentNode = null;
    }
    this.children = [];
    this.childNodes = [];
  }
  get childElementCount() {
    return this.children.length;
  }
  get firstElementChild() {
    return this.children[0] || null;
  }
  get lastElementChild() {
    return this.children[this.children.length - 1] || null;
  }
  get previousElementSibling() {
    const parent = this.parentElement;
    const index = parent ? parent.children.indexOf(this) : -1;
    return index > 0 ? parent.children[index - 1] : null;
  }
  setAttribute(key, value) {
    this._attrs.set(key, String(value));
    if (key === "class") this.className = value;
  }
  getAttribute(key) {
    return this._attrs.has(key) ? this._attrs.get(key) : null;
  }
  hasAttribute(key) {
    return this._attrs.has(key);
  }
  removeAttribute(key) {
    this._attrs.delete(key);
  }
  setRect(rect) {
    this._rect = {
      ...rect,
      right: rect.left + rect.width,
      bottom: rect.top + rect.height,
    };
  }
  _attach(child) {
    child.parentElement = child.parentNode = this;
    this.children.push(child);
    this.childNodes.push(child);
    if (this.isConnected) child._conn(true);
  }
  appendChild(child) {
    if (child.nodeType === 11) {
      for (const grandchild of [...child.children]) this._attach(grandchild);
      child.children = [];
      return child;
    }
    this._attach(child);
    return child;
  }
  append(...nodes) {
    for (const node of nodes)
      if (node && typeof node !== "string") this.appendChild(node);
  }
  prepend(...nodes) {
    for (const node of [...nodes].reverse())
      if (node && typeof node !== "string") {
        if (node.nodeType === 11) {
          for (const grandchild of [...node.children].reverse())
            this.insertBefore(grandchild, this.firstElementChild);
          node.children = [];
        } else this.insertBefore(node, this.firstElementChild);
      }
  }
  insertBefore(node, reference) {
    const index = reference ? this.children.indexOf(reference) : -1;
    node.parentElement = node.parentNode = this;
    if (index < 0) {
      this.children.push(node);
      this.childNodes.push(node);
    } else {
      this.children.splice(index, 0, node);
      this.childNodes.splice(index, 0, node);
    }
    if (this.isConnected) node._conn(true);
    return node;
  }
  replaceChildren(...nodes) {
    for (const child of this.children) {
      child.parentElement = child.parentNode = null;
      child._conn(false);
    }
    this.children = [];
    this.childNodes = [];
    this.append(...nodes);
  }
  remove() {
    const parent = this.parentElement;
    if (!parent) return;
    parent.children = parent.children.filter((node) => node !== this);
    parent.childNodes = parent.childNodes.filter((node) => node !== this);
    this.parentElement = this.parentNode = null;
    this._conn(false);
  }
  _conn(value) {
    this.isConnected = value;
    for (const child of this.children) child._conn(value);
  }
  contains(node) {
    return node === this || this.children.some((child) => child.contains(node));
  }
  matches(selector) {
    return matchSel(this, selector);
  }
  closest(selector) {
    for (let node = this; node; node = node.parentElement)
      if (matchSel(node, selector)) return node;
    return null;
  }
  querySelectorAll(selector) {
    const out = [];
    const walk = (node) => {
      for (const child of node.children) {
        if (matchSel(child, selector)) out.push(child);
        walk(child);
      }
    };
    walk(this);
    return out;
  }
  querySelector(selector) {
    return this.querySelectorAll(selector)[0] || null;
  }
  getBoundingClientRect() {
    const rect = this._rect;
    return { ...rect, right: rect.left + rect.width, bottom: rect.top + rect.height };
  }
  getClientRects() {
    return this._rect.width > 0 && this._rect.height > 0 ? [this._rect] : [];
  }
  addEventListener(type, listener) {
    if (!this._listeners.has(type)) this._listeners.set(type, new Set());
    this._listeners.get(type).add(listener);
  }
  removeEventListener(type, listener) {
    this._listeners.get(type)?.delete(listener);
  }
  dispatch(type, event = {}) {
    for (const listener of [...(this._listeners.get(type) ?? [])])
      listener.call(this, { type, target: this, ...event });
  }
  click() {
    this.dispatch("click");
  }
  focus() {
    if (this.ownerDocument) this.ownerDocument.activeElement = this;
  }
  blur() {
    if (this.ownerDocument?.activeElement === this)
      this.ownerDocument.activeElement = null;
  }
  animate(frames, options) {
    const animation = {
      id: options?.id || "",
      frames,
      options,
      playState: "running",
      currentTime: 0,
      effect: {
        getComputedTiming: () => ({ progress: 0.5, duration: options?.duration || 300 }),
      },
      cancel() {
        this.playState = "idle";
      },
      finished: new Promise(() => {}),
    };
    this._anims.push(animation);
    return animation;
  }
  cloneNode(deep) {
    const copy = new El(this.tagName);
    copy.className = this.className;
    copy.setRect(this._rect);
    for (const [key, value] of this._attrs) copy._attrs.set(key, value);
    if (deep)
      for (const child of this.children) copy.appendChild(child.cloneNode(true));
    return copy;
  }
}

function createSandbox(seed = {}) {
  const observers = [];
  const errors = [];
  const warnings = [];
  const downloads = [];
  const storageMap = new Map(Object.entries(seed));
  const doc = {
    nodeType: 9,
    visibilityState: "visible",
    hidden: false,
    activeElement: null,
    fonts: {
      addEventListener() {},
      removeEventListener() {},
    },
    documentElement: new El("HTML"),
    head: new El("HEAD"),
    body: new El("BODY"),
    _listeners: new Map(),
    createElement: (tag) => {
      const el = new El(tag);
      el.ownerDocument = doc;
      return el;
    },
    createElementNS: (_, tag) => {
      const el = new El(tag);
      el.ownerDocument = doc;
      return el;
    },
    createDocumentFragment: () => {
      const fragment = {
        nodeType: 11,
        children: [],
        childNodes: [],
        appendChild(node) {
          this.children.push(node);
          this.childNodes.push(node);
          return node;
        },
        append(...nodes) {
          for (const node of nodes) this.appendChild(node);
        },
      };
      return fragment;
    },
    createTreeWalker(root) {
      const nodes = [];
      const walk = (node) => {
        for (const child of node.children) {
          nodes.push(child);
          walk(child);
        }
      };
      walk(root);
      let index = 0;
      const walker = {
        currentNode: root,
        nextNode: () => (index < nodes.length ? (walker.currentNode = nodes[index++]) : null),
      };
      return walker;
    },
    getElementById: (id) => doc.body.querySelector(`[id="${id}"]`),
    querySelector: (selector) => doc.body.querySelector(selector),
    querySelectorAll: (selector) => doc.body.querySelectorAll(selector),
    addEventListener(type, listener) {
      if (!doc._listeners.has(type)) doc._listeners.set(type, new Set());
      doc._listeners.get(type).add(listener);
    },
    removeEventListener(type, listener) {
      doc._listeners.get(type)?.delete(listener);
    },
  };
  doc.documentElement.isConnected = doc.head.isConnected = doc.body.isConnected = true;
  doc.documentElement.ownerDocument = doc.head.ownerDocument = doc.body.ownerDocument = doc;

  const pane = doc.createElement("div");
  pane.setAttribute("data-dockkit-pane", "");
  pane.setAttribute("data-dockkit-pane-active", "true");
  pane.setRect({ left: 320, top: 0, width: 900, height: 800 });
  const headline = doc.createElement("div");
  headline.className = "x_headline";
  const titleGroup = doc.createElement("div");
  titleGroup.className = "x_titleGroup";
  const title = doc.createElement("span");
  title.textContent = "会话标题";
  titleGroup.append(title);
  headline.append(titleGroup);
  pane.append(headline);
  doc.body.append(pane);

  const computed = createStyle();
  computed.setProperty("--motion", "1");
  computed.setProperty("--e-out", "cubic-bezier(.33,1,.68,1)");
  let nowMs = 1000;
  const React = {
    createElement: () => ({}),
    Fragment: "f",
    createContext: (value) => ({ Provider: "P", Consumer: "C", v: value }),
    useState: (value) => [typeof value === "function" ? value() : value, () => {}],
    useRef: () => ({ current: null }),
    useMemo: (fn) => fn(),
    useCallback: (fn) => fn,
    useEffect() {},
    useLayoutEffect() {},
    useReducer: (reducer, initial) => [initial, () => {}],
    useContext: (context) => context.v,
    memo: (component) => component,
    forwardRef: (component) => component,
    useId: () => "i",
    useSyncExternalStore: (subscribe, get) => get(),
    Component: class {},
    Children: { map: () => [], toArray: () => [] },
    isValidElement: () => false,
  };
  const events = new EventTarget();
  const win = {
    document: doc,
    console: {
      log() {},
      info() {},
      debug() {},
      warn: (...args) => warnings.push(args),
      error: (...args) => errors.push(args),
    },
    React,
    Element: El,
    HTMLElement: El,
    Node: { ELEMENT_NODE: 1 },
    innerWidth: 1440,
    innerHeight: 900,
    location: { href: "http://localhost/" },
    navigator: {},
    performance: { now: () => nowMs },
    getComputedStyle: () => computed,
    matchMedia: () => ({
      matches: false,
      addEventListener() {},
      removeEventListener() {},
    }),
    MutationObserver: class {
      constructor(callback) {
        this.cb = callback;
        this.q = [];
        this.active = false;
        observers.push(this);
      }
      observe() {
        this.active = true;
      }
      disconnect() {
        this.active = false;
      }
      takeRecords() {
        return this.q.splice(0);
      }
    },
    ResizeObserver: class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
    requestAnimationFrame: (callback) => setTimeout(() => callback(nowMs), 0),
    cancelAnimationFrame: (id) => clearTimeout(id),
    setTimeout,
    clearTimeout,
    setInterval,
    clearInterval,
    addEventListener: events.addEventListener.bind(events),
    removeEventListener: events.removeEventListener.bind(events),
    dispatchEvent: events.dispatchEvent.bind(events),
    localStorage: {
      get length() {
        return storageMap.size;
      },
      key: (index) => [...storageMap.keys()][index] ?? null,
      getItem: (key) => (storageMap.has(key) ? storageMap.get(key) : null),
      setItem: (key, value) => storageMap.set(key, String(value)),
      removeItem: (key) => storageMap.delete(key),
    },
    visualViewport: {
      width: 1440,
      height: 900,
      addEventListener() {},
      removeEventListener() {},
    },
    Blob: class {
      constructor(parts, options) {
        this.parts = parts;
        this.type = options?.type || "";
      }
    },
    URL: {
      createObjectURL: (blob) => {
        downloads.push({
          type: blob.type,
          text: blob.parts.join(""),
        });
        return "blob:usage";
      },
      revokeObjectURL() {},
    },
    __ModuleLoader__: {
      load(module) {
        win.__loaded = module;
      },
    },
  };
  win.window = win;
  const sandbox = vm.createContext({
    ...win,
    globalThis: win,
    URL: globalThis.URL,
    AbortController,
    Promise,
    Map,
    Set,
    WeakMap,
    WeakSet,
    Symbol,
    Intl,
    Date,
    Math,
    Object,
    Array,
    Number,
    String,
    Boolean,
    RegExp,
    Error,
    TypeError,
    ReferenceError,
    JSON,
    BigInt,
    queueMicrotask,
  });
  sandbox.globalThis = sandbox;
  sandbox.window = win;
  vm.runInContext(readFileSync(ENTRY, "utf8"), sandbox);
  vm.runInContext(readFileSync(CHUNK, "utf8"), sandbox);
  const plugin = win.__loaded.factory((name) => (name === "react" ? React : null));
  const cleanups = [];
  plugin.apply({
    theme: { overrideTokens: () => () => {} },
    slots: { inject: () => () => {}, register: () => () => {} },
    layout: { on: () => () => {}, getState: () => ({}) },
    uiWorkspace: { getState: () => ({}), subscribe: () => () => {} },
    locale: {
      get: () => "zh-CN",
      subscribe: () => () => {},
      register: () => () => {},
      bind: () => () => "zh",
    },
    remote: {},
    on: () => () => {},
    inject: () => () => {},
    effect(fn) {
      const cleanup = fn();
      if (typeof cleanup === "function") cleanups.push(cleanup);
    },
  });
  return {
    win,
    doc,
    pane,
    errors,
    warnings,
    downloads,
    storageMap,
    store: win.D.usageStore,
    dispose() {
      for (const cleanup of cleanups.reverse())
        try {
          cleanup();
        } catch {}
    },
  };
}

const settle = async (times = 6) => {
  for (let index = 0; index < times; index += 1)
    await new Promise((resolve) => setTimeout(resolve, 10));
};

function seedLedger(now = Date.now()) {
  const daySerial = Math.floor(
    Date.UTC(
      new Date(now).getFullYear(),
      new Date(now).getMonth(),
      new Date(now).getDate(),
    ) / 864e5,
  );
  return {
    "claudeSuiteTokenLedger": JSON.stringify({
      days: {
        [String(daySerial)]: { tok: 920, s: { alpha: 600, beta: 320 } },
      },
      sessions: {
        alpha: { tok: 600, at: now, e: 1 },
        beta: { tok: 320, at: now, e: 1 },
      },
    }),
  };
}

export { El, createSandbox, settle, seedLedger };
