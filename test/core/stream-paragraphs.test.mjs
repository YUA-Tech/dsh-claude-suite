import test from "node:test";
import assert from "node:assert/strict";
import { trackParagraphs } from "../../src/engine/streamParagraphs.js";

function harness() {
  let resize;
  const observed = new Set();
  const env = {
    CSS: { supports: () => true },
    ResizeObserver: class {
      constructor(callback) {
        resize = callback;
      }
      observe(node) {
        observed.add(node);
      }
      unobserve(node) {
        observed.delete(node);
      }
      disconnect() {
        observed.clear();
      }
    },
  };
  function block(tagName = "P", interactive = false) {
    return {
      tagName,
      nextElementSibling: {},
      attrs: new Map(),
      hasAttribute(key) {
        return this.attrs.has(key);
      },
      querySelector: () => interactive,
      setAttribute(key, value) {
        this.attrs.set(key, String(value));
      },
      removeAttribute(key) {
        this.attrs.delete(key);
      },
    };
  }
  const observer = trackParagraphs(env, { contains: (n) => !n.detached });
  const measure = (target, height) => resize([{ target, contentRect: { height } }]);
  const append = (previousSibling, addedNodes = [], removedNodes = [], lastElementChild = null) =>
    observer.update([
      {
        type: "childList",
        target: { matches: () => true, lastElementChild },
        previousSibling,
        addedNodes,
        removedNodes,
      },
    ]);
  return { observed, block, observer, append, measure };
}

test("a completed paragraph uses a single real size and cleanup rejects stale deliveries", () => {
  const { observed, block, observer, append, measure } = harness();
  const first = block(),
    second = block(),
    live = block();
  live.nextElementSibling = null;
  append(first, [second, live, block("PRE"), block("P", true)]);
  assert.deepEqual([...observed], [first, second]);
  measure(first, 381.75);
  assert.equal(first.attrs.get("data-cs-prose"), "381.75");
  append(first);
  assert.deepEqual([...observed], [second]);
  observer.dispose();
  measure(second, 459);
  assert.equal(observed.size + first.attrs.size + second.attrs.size, 0);
});
test("short, detached or reactivated prose and unsupported browsers keep native sizing", () => {
  const { observed, block, observer, append, measure } = harness();
  assert.equal(trackParagraphs({}, {}), undefined);
  const short = block(),
    first = block(),
    last = block(),
    removed = block();
  append(short, [first, last, removed]);
  measure(short, 40);
  first.detached = true;
  measure(first, 205);
  measure(last, 555);
  assert.equal(short.attrs.size + first.attrs.size, 0);
  last.nextElementSibling = null;
  append(null, [], [removed], last);
  measure(removed, 205);
  assert.equal(observed.size + last.attrs.size + removed.attrs.size, 0);
  observer.dispose();
});
