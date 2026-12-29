import { ownsAssistant } from "./chatSlot.js";
import { createStreamClock } from "./streamClock.js";
import { committed } from "./streamCommits.js";
import { advance, scanFence } from "./streamTiming.js";
export { advance, scanFence };
import { findChatRow } from "./chatBinding.js";
// Pace only the live suffix. The host owns the full message, parsing and controls.
const SLOT = "conversation.chat.node";
const activeRows = new WeakMap();
export const pacedRow = (root) => activeRows.get(root?.closest?.("[data-chat-node-key]"));

// A buffered suffix must never delay unrelated host metadata.
function sameFields(a, b, skip) {
  for (const key in a) if (key !== skip && a[key] !== b[key]) return false;
  for (const key in b) if (!(key in a)) return false;
  return true;
}

export function installStreamPacing(host, React, stream, cse, studio, env) {
  const clock = cse?.frames?.stream ?? env;
  if (
    !React?.useLayoutEffect ||
    !React.useRef ||
    !React.useState ||
    !React.createElement ||
    !clock?.requestAnimationFrame ||
    !env.Intl?.Segmenter ||
    !host.slots?.entries
  )
    return;
  const segmenter = new env.Intl.Segmenter(undefined, { granularity: "grapheme" });
  if (!segmenter.segment("a").containing) return;
  const doc = env.document;
  const live = new Set();
  const stats = { ticks: 0, sleeps: 0, releases: 0, commits: 0, direct: 0, merged: 0, errors: 0 };
  const driver = createStreamClock({ clock, env, cse, studio, stream, segmenter, blocked, stats });
  let entry,
    original,
    wrapper,
    disposed = false;
  const wrappers = new WeakMap();
  // Another plugin may wrap our wrapper before we re-take the slot.
  const Paced = React.useContext && React.createContext?.(null);
  function blocked() {
    return disposed || doc.hidden || studio?.blocked?.("stream") || cse?.enabled?.() === false;
  }
  function stop(state) {
    driver.cancel(state);
    state.stopped = true;
    detach(state);
    live.delete(state);
  }
  function detach(state) {
    state.observer?.disconnect();
    state.unwatch?.();
    if (state.row && activeRows.get(state.row) === state) activeRows.delete(state.row);
    state.row = state.observer = state.unwatch = null;
    state.outside = false;
  }
  function locate(state, node, part) {
    // The host may mount or replace the row after our first commit.
    if (
      state.row?.isConnected &&
      (!state.row.hasAttribute ||
        (state.row.getAttribute("data-chat-node-key") === String(node.key) &&
          (!state.session ||
            state.row.closest("[data-conversation-session]")?.getAttribute("data-conversation-session") ===
              state.session) &&
          (!part || state.row.getAttribute("data-chat-group-part") === part)))
    )
      return;
    detach(state);
    const row = findChatRow(env, state.session, node.key, part);
    if (!row) return;
    state.row = row;
    activeRows.set(row, state);
    if (part === "reasoning") state.unwatch = stream.watchReasoning?.(row);
    if (env.IntersectionObserver) {
      const observer = (state.observer = new env.IntersectionObserver(
        (records) => {
          if (state.stopped || state.observer !== observer || !records.length) return;
          state.outside = !records[records.length - 1].isIntersecting;
          if (!state.outside && state.timer && state.wake) {
            env.clearTimeout(state.timer);
            state.wake();
          }
        },
        { rootMargin: "96px" },
      ));
      state.observer.observe(row);
    }
  }
  function wrap(Inner) {
    return function PacedAssistant(props) {
      const ref = React.useRef(null);
      const [, render] = React.useState(0);
      const outer = Paced && React.useContext(Paced);
      const node = props.node,
        data = node?.data,
        blocks = data?.blocks;
      const index = Array.isArray(blocks) ? blocks.length - 1 : -1;
      const block = blocks?.[index],
        text = block?.text;
      const reasoning = block?.kind === "reasoning";
      const enabled =
        typeof node?.key === "string" &&
        data?.status === "running" &&
        typeof text === "string" &&
        (reasoning || block.kind === "text") &&
        (!props.groupPart || props.groupPart === (reasoning ? "reasoning" : "response")) &&
        outer !== node.key &&
        !blocked();
      const prev = ref.current;
      const same =
        enabled &&
        prev &&
        !prev.stopped &&
        prev.key === node.key &&
        prev.session === props.sessionId &&
        prev.step === data.step &&
        prev.turn === data.turn &&
        prev.part === props.groupPart &&
        prev.index === index &&
        prev.reasoning === reasoning &&
        text.startsWith(prev.text);
      // Never mask a correction, tool transition, interruption or final message.
      const direct = same && driver.accept(prev, text);
      let shown = node;
      if (same && !direct && prev.length < text.length) {
        // Keep the memoized host row stable while new chunks wait for a frame.
        if (
          prev.presented === prev.length &&
          prev.view &&
          sameFields(node, prev.view, "data") &&
          sameFields(data, prev.view.data, "blocks") &&
          sameFields(block, prev.view.data.blocks[index], "text") &&
          blocks.every((item, i) => i === index || prev.view.data.blocks[i] === item)
        )
          shown = prev.view;
        else {
          const copy = blocks.slice();
          copy[index] = { ...block, text: text.slice(0, prev.length) };
          shown = { ...node, data: { ...data, blocks: copy } };
        }
      }
      React.useLayoutEffect(() => {
        if (!same && prev) {
          stop(prev);
          ref.current = null;
        }
        if (!enabled || disposed) return;
        const now = env.performance.now();
        let state = ref.current;
        if (!state) {
          // Do not animate existing history when a running row remounts.
          state = ref.current = {
            key: node.key,
            session: props.sessionId,
            step: data.step,
            turn: data.turn,
            part: props.groupPart,
            index,
            reasoning,
            length: text.length,
            text,
            offset: 0,
            open: "",
            last: now,
            tick: now,
            credit: 0,
            scale: 1,
            frame: 0,
            redraw: () => render((n) => n + 1),
          };
          live.add(state);
        }
        const priorRow = state.row;
        try {
          locate(state, node, props.groupPart);
        } catch {
          stats.errors++;
          detach(state);
        }
        const changed = state.view !== shown || priorRow !== state.row;
        // Fast replay can replace thousands of glyphs in one commit.
        // The browser can display that snapshot immediately without
        // walking all of its text nodes to animate already stale content.
        if (changed)
          state.bulk = shown.data.blocks[index].text.length - (state.presented ?? state.length) > 1024;
        state.view = shown;
        state.presented = shown.data.blocks[index].text.length;
        if (state.text !== text || state.code === undefined) {
          if (direct) {
            driver.cancel(state);
            state.length = text.length;
            state.last = now;
            state.credit = state.checkpoint = 0;
            stats.direct++;
          }
          const pending = state.length < state.text.length;
          if (!pending) {
            state.tick = now;
            if (state.length < text.length) {
              state.checkpoint = text.length;
              state.deadline = now + 135;
            }
          } else stats.merged++;
          state.text = text;
          // Preserve the pending code snapshot across a closing fence.
          const finishCode = state.open || (pending && state.code);
          state.code = scanFence(state, text) || !!finishCode;
        }
        if (changed && state.row) {
          stats.commits++;
          try {
            committed(stream, state.row);
          } catch {
            stats.errors++;
          }
        }
        driver.start(state);
      });
      React.useLayoutEffect(
        () => () => {
          if (ref.current) stop(ref.current);
          ref.current = null;
        },
        [],
      );
      const child = React.createElement(Inner, shown === node ? props : { ...props, node: shown });
      return Paced ? React.createElement(Paced.Provider, { value: node?.key }, child) : child;
    };
  }
  function restore() {
    if (entry && entry.component === wrapper) {
      try {
        entry.component = original;
      } catch {
        stats.errors++;
      }
    }
    entry = original = wrapper = null;
  }
  function bind() {
    if (disposed) return;
    const entries = host.slots.entries(SLOT);
    const rows = entries.filter((e) => e.options?.key === "assistant-step");
    if (rows.length !== 1) return restore();
    const candidate = rows[0],
      inner = candidate.component;
    if (
      !ownsAssistant(candidate, entries) ||
      (typeof inner !== "function" && inner?.$$typeof !== Symbol.for("react.memo"))
    )
      return restore();
    if (candidate === entry && inner === wrapper) return;
    const known = wrappers.get(inner);
    const next = known ? inner : wrap(inner);
    restore();
    try {
      candidate.component = next;
    } catch {
      stats.errors++;
      return;
    }
    if (candidate.component !== next) return;
    entry = candidate;
    original = known || inner;
    wrapper = next;
    wrappers.set(next, original);
  }
  let off, report;
  function flush() {
    if (!blocked()) return;
    for (const state of [...live]) {
      stop(state);
      state.redraw();
    }
  }
  let unsub, detachMode;
  try {
    doc.addEventListener("visibilitychange", flush);
    unsub = studio?.subscribe?.(flush);
    detachMode = cse?.onMode?.(flush);
    const refresh = () => {
      try {
        bind();
      } catch {
        stats.errors++;
      }
    };
    if (typeof host.slots.subscribe === "function") off = host.slots.subscribe(SLOT, refresh);
    else if (typeof host.on === "function")
      off = host.on("slots/changed", (key) => {
        if (key === SLOT) refresh();
      });
    report = cse?.attachTelemetry?.("streamPacing", () => ({
      ...stats,
      bound: !!entry && entry.component === wrapper,
      live: live.size,
    }));
    bind();
  } catch {
    dispose();
    return;
  }
  return dispose;
  function dispose() {
    if (disposed) return;
    disposed = true;
    doc.removeEventListener("visibilitychange", flush);
    report?.();
    detachMode?.();
    flush();
    restore();
    if (typeof off === "function") off();
    if (typeof unsub === "function") unsub();
  }
}
