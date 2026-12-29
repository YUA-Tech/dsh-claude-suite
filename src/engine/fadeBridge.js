import { trackParagraphs } from "./streamParagraphs.js";
import { observeCommits } from "./streamCommits.js";
import { pacedRow } from "./streamPacing.js";

const ATTR = "data-streaming";
const MASK = "data-cs-tail-mask";
const EXCLUDE =
  'a,button,input,select,textarea,summary,details,[href],[role="link"],[role="button"],[contenteditable="true"],pre,code,kbd,samp,var,mark,del,ins,.shiki,.hljs,[class*="hljs-"],.token,[data-highlighted],table,math,mjx-container,.katex,.katex-display,img,video,audio,iframe,svg';
// Evaluate only the current block on structural changes. Pure text
// appends cannot introduce a link, a code token or an interactive element.
function mask(root, item, records) {
  const last = root.lastElementChild;
  if (item.last === last && !records?.some((record) => record.type !== "characterData")) return;
  item.last = last;
  const show =
    !!last?.matches("p,ul,ol,blockquote,h1,h2,h3,h4,h5,h6") &&
    !last.matches(EXCLUDE) &&
    (!last.childElementCount || !last.querySelector(EXCLUDE));
  if (show !== !!item.masked) root.toggleAttribute?.(MASK, (item.masked = show));
}

const ROOT = "[data-streaming]";
const HIDDEN =
  '[hidden],[aria-hidden="true"],[data-turn-process-hidden],[data-claude-ghost],[data-csu-closing]';
const PANE = '[data-slot="main.conversation"],[data-dockkit-pane]';

// A reasoning summary can be a nested streaming root. Observe each rendered
// subtree exactly once, including simultaneous sessions in split panes.
export function createFadeBridge(env, stream, studio, fade) {
  const roots = new Map();
  const stats = { commitBatches: 0, observerBatches: 0, bulkBatches: 0, scans: 0 };
  let disposed = false,
    scopes = new Set();
  function visible(root) {
    if (!root.isConnected || !root.hasAttribute(ATTR) || root.closest?.(HIDDEN)) return false;
    if (root.parentElement?.closest?.(ROOT)) return false;
    return !scopes.size || scopes.has(root.closest?.(PANE));
  }
  function release(root, item, tail) {
    roots.delete(root);
    item.paragraphs?.dispose();
    if (item.masked) root.removeAttribute?.(MASK);
    const final = tail ?? item.observer.takeRecords?.();
    item.observer.disconnect();
    if (root.isConnected && final?.length && fade.acceptsEdits()) fade.ingest(root, final);
    fade.clearRoot(root);
  }
  function deliver(root, item, records, native) {
    if (disposed || roots.get(root) !== item || !records?.length) return;
    if (!visible(root)) return release(root, item, records);
    item.paragraphs?.update(records);
    mask(root, item, records);
    const state = pacedRow(root);
    if (state?.outside || state?.bulk) {
      if (state.bulk) stats.bulkBatches++;
      return fade.clearRoot(root, { graceful: false });
    }
    if (native) stats.commitBatches++;
    else stats.observerBatches++;
    fade.ingest(root, records);
  }
  function add(root) {
    if (roots.has(root) || !visible(root)) return;
    if (!env.MutationObserver) return fade.syncRoot(root);
    const item = { row: root.closest?.("[data-chat-node-key]") };
    const observer = (item.observer = new env.MutationObserver((records) =>
      deliver(root, item, records, false),
    ));
    observer.observe(root, {
      childList: true,
      subtree: true,
      characterData: true,
      characterDataOldValue: true,
      attributes: true,
      attributeFilter: [ATTR, "role", "href", "contenteditable", "data-highlighted", "class"],
    });
    item.paragraphs = trackParagraphs(env, root);
    roots.set(root, item);
    mask(root, item);
    if (!pacedRow(root)?.outside) fade.syncRoot(root);
  }
  function discover(node) {
    if (node.hasAttribute?.(ATTR)) return add(node);
    if (node.nodeType === 1 && (!node.firstElementChild || node.closest?.(ROOT))) return;
    for (const root of node.querySelectorAll?.(ROOT) ?? []) add(root);
  }
  function sync(records) {
    if (disposed) return;
    const running = stream?.isStreaming?.() && !studio.blocked("stream") && fade.acceptsEdits();
    if (!records) {
      const next = new Set();
      if (running)
        for (const { scope, phase } of stream.getActiveScopes?.() ?? [])
          if (phase === "live") next.add(scope);
      const same = next.size === scopes.size && [...next].every((scope) => scopes.has(scope));
      scopes = next;
      if (running && same && roots.size) {
        for (const [root, item] of roots) if (!visible(root)) release(root, item);
        if (roots.size) return;
      }
    }
    for (const [root, item] of roots) {
      if (!running || !visible(root)) release(root, item);
      else item.row = root.closest?.("[data-chat-node-key]");
    }
    if (!running) return;
    if (!records) {
      stats.scans++;
      if (scopes.size) for (const pane of scopes) discover(pane);
      else discover(env.document);
    } else
      for (const record of records) {
        if (
          record.attributeName === ATTR ||
          record.attributeName === "data-turn-process-hidden" ||
          record.attributeName === "hidden" ||
          record.attributeName === "aria-hidden"
        ) {
          discover(record.target);
          continue;
        }
        if (record.type !== "childList" || record.target.closest?.(ROOT)) continue;
        for (const node of record.addedNodes ?? [])
          if (node.nodeType === 1 && node.isConnected) discover(node);
      }
  }
  const off = observeCommits(stream, (row) => {
    for (const [root, item] of roots) {
      if (item.row === row) deliver(root, item, item.observer.takeRecords?.(), true);
    }
  });
  return {
    sync,
    get size() {
      return roots.size;
    },
    snapshot: () => ({ ...stats, observers: roots.size }),
    dispose() {
      disposed = true;
      off();
      for (const [root, item] of roots) {
        item.observer.disconnect();
        item.paragraphs?.dispose();
        if (item.masked) root.removeAttribute?.(MASK);
      }
      roots.clear();
      scopes.clear();
    },
  };
}
