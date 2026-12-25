import { pacedRow } from "../engine/streamPacing.js";
import { layoutTargets } from "../engine/layoutTargets.js";
import { createStreamFadeController } from "../engine/streamFade.js";
import { bindPrimaryIcons } from "./primaryIcon.js";
import { bindBeforeMatchExpand, bindProcessMotion } from "./stepFold.js";
const STREAM_ATTR = "data-streaming";
const STREAM_SELECTOR = "[data-streaming]";
export default function initInstallContinuity(cseModule) {
  function installContinuity({ env, cse, domBus, spatial, stream, studio, media }) {
    const doc = env.document,
      scope = cse.resources.scope();
    const rail = '[data-slot="conversation.input.attachments"] [role="group"]';
    const item = rail + ">div";
    const card = "[data-composer-card]",
      control =
        '[data-composer-attachments],[data-attachment],[data-model-control],button[aria-haspopup],button[aria-busy],[data-slot="conversation.input.permission"] button,' +
        item;
    const region =
      'nav.csb,[data-sidebar-drawer],[data-rightbar-col],[data-dockkit-pane],[data-global-panel],[data-cs-rail-column="sidebar"],[class*="_sidebarCol"],[class*="_rightbarCol"],[class*="_mainPanel"]';
    const session = "[data-conversation-session]",
      scroll = "[data-conversation-scroll]";
    const row =
      '[data-chat-flow-kind="user"],[data-chat-flow-kind="assistant-step"][data-chat-group-part="response"]';
    const running =
      '[data-chat-running]:not([aria-hidden="true"]):not([data-chat-running="false"]),[data-chat-motion]';
    const live = '[data-streaming],[data-claude-tail="live"]';
    const block = "p,h1,h2,h3,h4,h5,h6,li,pre,table,blockquote";
    const skip =
      '[hidden],[aria-hidden="true"],[inert],[data-claude-ghost],[data-turn-process-hidden],[data-csu-closing]';
    const tabStrip = "[data-conversation-tabs]",
      settingsNav = '[data-shortcut-modal="settings"] nav',
      changes = new Map();
    const entering = new WeakSet(),
      waiting = new WeakSet(),
      watched = new Map(),
      playing = new Map(),
      seen = new WeakSet(),
      sessions = new WeakMap(),
      pending = new Set(),
      cascades = new Set();
    let measureLayout = true,
      ro = null,
      frame = 0,
      scan = true,
      dead = false,
      pressure = 0,
      lastHeadingAt = 0;
    const now = () => env.performance.now();
    const limited = () => (cse.load?.() ?? cse.motion.pressure()) > 0 || pressure > 0;
    function stop(el) {
      const job = playing.get(el);
      if (job) {
        playing.delete(el);
        job.cancel();
      }
    }
    function track(el, job) {
      if (!job?.animation) return;
      playing.set(el, job);
      const clear = () => {
        if (playing.get(el) !== job) return;
        playing.delete(el);
        if (job.toRect && watched.has(el))
          for (const [child, state] of watched) {
            if (!state.rect && el.contains(child)) {
              layout();
              break;
            }
          }
      };
      job.animation.finished?.then(clear, clear);
    }
    function animate(el, type, distance, opacity, duration, delay = 0, owner) {
      if (
        studio.blocked(type) ||
        !el.isConnected ||
        !el.animate ||
        !cse.motion.allowDecoration()
      )
        return;
      stop(el);
      const first = {
        opacity: 1 - (1 - opacity) * studio.force(),
      };
      if (distance) first.translate = "0 " + distance * studio.force() + "px";
      try {
        const a = cse.motion.animate(
          el,
          [first, {}],
          {
            id: "cs-" + type,
            duration: Math.min(
              type === "history" ? 220 : Infinity,
              duration / studio.speed(),
            ),
            delay,
            easing: studio.curve(),
            fill: "backwards",
          },
          type,
          true,
        );
        track(el, {
          owner,
          animation: a,
          cancel: () => a.cancel(),
        });
      } catch {}
    }
    function queue() {
      if (frame || dead || studio.blocked()) return;
      if (!scan && !measureLayout && !cascades.size && !changes.size) {
        frame = cse.schedule(() => {
          frame = 0;
          if (scan || measureLayout || cascades.size || changes.size) {
            queue();
            return;
          }
          write(cse.geometry.measure(read));
        }, "mixed");
        return;
      }
      frame = cse.schedulePipeline(
        () => {
          try {
            return read();
          } catch (error) {
            frame = 0;
            throw error;
          }
        },
        null,
        write,
      );
    }
    function layout() {
      measureLayout = true;
      queue();
    }
    function refresh() {
      scan = true;
      layout();
    }
    function discover() {
      scan = false;
      const selected = layoutTargets(doc, studio, {
        card,
        region,
        control,
        skip,
      });
      for (const el of watched.keys())
        if (!selected.has(el)) {
          stop(el);
          ro?.unobserve(el);
          watched.delete(el);
          entering.delete(el);
        }
      for (const [el, type] of selected) {
        if (watched.has(el)) continue;
        if (
          type === "composer" &&
          el.matches(control) &&
          watched.get(el.closest(card))?.rect
        )
          entering.add(el);
        watched.set(el, { type, rect: null });
        ro?.observe(el);
      }
      if (!studio.disabled("history"))
        for (const el of doc.querySelectorAll(session)) {
          const attribute = el.getAttribute("data-conversation-session");
          const previous = sessions.get(el);
          if (attribute && previous?.id !== attribute) {
            // A session change in a neighbouring pane must not throttle this pane.
            for (const [node, job] of playing) if (job.owner === el) stop(node);
            waiting.delete(el);
            const time = now();
            sessions.set(el, {
              id: attribute,
              time,
              rapid: !!previous && time - previous.time < 300,
            });
            cascades.add(el);
          }
        }
    }
    const visible = (r, b) =>
      r.width > 0 &&
      r.height > 0 &&
      r.bottom > b.top &&
      r.top < b.bottom &&
      r.right > b.left &&
      r.left < b.right;
    function read() {
      if (dead || studio.blocked()) return null;
      if (scan) {
        discover();
        measureLayout = true;
      }
      const viewport = {
        top: 0,
        left: 0,
        right: env.innerWidth,
        bottom: env.innerHeight,
      };
      const jobs = [],
        changed = new Set();
      // Only migrate the host underline when both tab endpoints survive the commit.
      for (const [strip, old] of changes) {
        if (
          !strip.isConnected ||
          !strip.contains(old) ||
          studio.disabled("layout") ||
          limited()
        )
          continue;
        const vertical = strip.matches(settingsNav);
        const el = strip.querySelector(
          vertical
            ? 'button[aria-current="true"][data-modal-autofocus]'
            : '[role="tab"][aria-selected="true"]',
        );
        if (!el || el === old) continue;
        const a = cse.geometry.rect(old),
          b = cse.geometry.rect(el);
        if (
          !visible(a, viewport) ||
          !visible(b, viewport) ||
          Math.abs(vertical ? a.left - b.left : a.top - b.top) > 2
        )
          continue;
        const active = playing.get(old),
          progress = active?.animation.effect?.getComputedTiming().progress;
        const dx =
          (vertical
            ? a.top - b.top
            : a.left + a.width / 2 - b.left - b.width / 2) +
          (active?.dx || 0) * (1 - (progress ?? 0));
        if (Math.abs(dx) > 1 && Math.abs(dx) < 480)
          jobs.push({
            el,
            type: "layout",
            old,
            dx,
            vertical,
          });
      }
      changes.clear();
      if (measureLayout)
        for (const [el, state] of watched) {
          if (!el.isConnected) continue;
          // The DSH grid owns both tracks and the composer during a rail
          // transition. Never feed intermediate native widths back into FLIP.
          if (
            el.closest('[class*="_frame"]:is([data-animating],[data-cs-rail-slide],[data-dragging])')
          ) {
            if (playing.get(el)?.toRect) stop(el);
            entering.delete(el);
            state.rect = null;
            continue;
          }
          const parentRail = el.matches(item) ? el.parentElement : null;
          if (parentRail) {
            // Do not turn native rail scrolling into a layout animation.
            if (state.scroll !== parentRail.scrollLeft) state.rect = null;
            state.scroll = parentRail.scrollLeft;
          }
          let ancestor = el.parentElement;
          while (ancestor && !playing.get(ancestor)?.toRect)
            ancestor = ancestor.parentElement;
          if (ancestor) {
            state.rect = null;
            continue;
          }
          const before = state.rect,
            r = cse.geometry.rect(el);
          if (
            before &&
            el.matches("[data-dockkit-pane]") &&
            Math.abs(before.width - r.width) +
              Math.abs(before.height - r.height) >
              0 &&
            el.querySelector("[data-claude-shared-morph]")
          ) {
            state.rect = null;
            continue;
          }
          if (
            !visible(r, viewport) ||
            (parentRail && !visible(r, cse.geometry.rect(parentRail))) ||
            el.closest(
              '[data-claude-shared-morph="active"],[data-claude-home-enter]',
            )
          ) {
            entering.delete(el);
            state.rect = null;
            continue;
          }
          let to = r;
          const current = playing.get(el);
          if (current?.toRect) {
            const transform = env.getComputedStyle(el).transform;
            if (transform !== "none" && env.DOMMatrixReadOnly) {
              const mat = new env.DOMMatrixReadOnly(transform);
              if (mat.a > 0 && mat.d > 0) {
                const width = r.width / mat.a,
                  height = r.height / mat.d;
                to = {
                  width,
                  height,
                  left: r.left + (r.width - width) / 2 - mat.e,
                  top: r.top + (r.height - height) / 2 - mat.f,
                };
              }
            }
          }
          state.rect = to;
          if (
            !before &&
            entering.delete(el) &&
            !limited() &&
            jobs.length < 8 &&
            !changed.has(el.closest(card))
          )
            jobs.push({
              el,
              type: "composer",
              enter: true,
            });
          if (!before || limited()) continue;
          const delta = Math.max(
            Math.abs(before.left - to.left),
            Math.abs(before.top - to.top),
            Math.abs(before.width - to.width),
            Math.abs(before.height - to.height),
          );
          if (
            delta < 1 ||
            (state.type === "composer" &&
              el.matches(card) &&
              Math.abs(before.height - to.height) < 4 &&
              Math.abs(before.width - to.width) < 2)
          )
            continue;
          let parent = el.parentElement;
          while (parent && !changed.has(parent)) parent = parent.parentElement;
          if (
            parent ||
            jobs.length >= 8 ||
            (el.closest(scroll) && !el.closest(card)) ||
            (!current && env.getComputedStyle(el).transform !== "none")
          )
            continue;
          changed.add(el);
          const factor = Math.min(
            1,
            studio.force(),
            60 /
              Math.max(
                1,
                Math.abs(before.width - to.width),
                Math.abs(before.height - to.height),
              ),
          );
          const from = {};
          for (const k of ["left", "top", "width", "height"])
            from[k] = to[k] + (before[k] - to[k]) * factor;
          if (
            el.contains(doc.activeElement) &&
            doc.activeElement.matches("textarea,input,[contenteditable]")
          ) {
            from.width = to.width;
            from.height = to.height;
          }
          jobs.push({
            el,
            type: state.type,
            from,
            to,
          });
        }
      measureLayout = false;
      for (const owner of cascades) {
        waiting.delete(owner);
        if (
          !owner.isConnected ||
          owner.closest(skip) ||
          owner.dataset.contentPhase === "hero" ||
          owner.querySelector(live + "," + running) ||
          studio.disabled("history")
        )
          continue;
        const view = owner.matches(scroll)
          ? owner
          : owner.querySelector(scroll) || owner;
        if (
          spatial.isScrollingFast(view) ||
          view.closest('[data-chat-running="true"]')
        )
          continue;
        const bounds = cse.geometry.rect(view),
          rapid = limited() || sessions.get(owner)?.rapid;
        const rows = view.querySelectorAll(row);
        if (
          !rows.length ||
          view.querySelector(
            '[data-chat-history="loading"],[data-chat-history="processing"]',
          )
        ) {
          waiting.add(owner);
          continue;
        }
        // Rows are in visual order. Bound geometry reads for long histories scrolled away from the end.
        let end = rows.length;
        if (end > 80 && cse.geometry.rect(rows[end - 1]).top >= bounds.bottom) {
          let lo = 0,
            hi = end;
          while (lo < hi) {
            const mid = (lo + hi) >> 1;
            if (cse.geometry.rect(rows[mid]).top >= bounds.bottom) hi = mid;
            else lo = mid + 1;
          }
          end = lo;
        }
        let count = 0;
        for (
          let i = end - 1;
          i >= 0 && i >= end - 32 && count < (rapid ? 2 : 7);
          i--
        ) {
          const el = rows[i];
          if (el.closest(skip + ",[data-chat-motion]")) continue;
          const rect = cse.geometry.rect(el);
          if (!visible(rect, bounds) || !visible(rect, viewport)) continue;
          jobs.push({
            el,
            type: "history",
            owner,
            sessionId: sessions.get(owner)?.id,
            rapid,
            i: count++,
          });
        }
      }
      cascades.clear();
      // Stream Core already tracks scroll detachment. Avoid forcing live Markdown layout per new block.
      for (const el of pending)
        if (
          el.isConnected &&
          !el.closest(skip + ',[data-claude-scroll-follow="detached"]') &&
          el.closest(live)
        ) {
          jobs.push({
            el,
            type: "stream",
          });
        }
      pending.clear();
      return jobs;
    }
    function write(jobs) {
      frame = 0;
      if (!jobs || dead || studio.blocked()) return;
      for (const {
        el,
        type,
        from,
        to,
        rapid,
        i,
        enter,
        owner,
        sessionId,
        old,
        dx,
        vertical,
      } of jobs) {
        if (!el.isConnected || studio.blocked(type)) continue;
        if (
          (type === "history" || type === "stream") &&
          el.closest("[data-chat-motion]")
        )
          continue;
        if (
          type === "stream" &&
          (!el.closest(live) ||
            el.closest(skip + ',[data-claude-scroll-follow="detached"]'))
        )
          continue;
        if (
          type === "history" &&
          (!owner?.contains(el) ||
            owner.getAttribute("data-conversation-session") !== sessionId)
        )
          continue;
        if (
          (type === "composer" || type === "layout") &&
          el.closest(
            '[data-claude-shared-morph="active"],[data-claude-home-enter]',
          )
        )
          continue;
        if (old) {
          stop(old);
          stop(el);
          if (
            !env.KeyframeEffect ||
            !("pseudoElement" in env.KeyframeEffect.prototype) ||
            !cse.motion.allowDecoration()
          )
            continue;
          try {
            const animation = cse.motion.animate(
              el,
              [
                {
                  translate: vertical ? "0 " + dx + "px" : dx + "px 0",
                },
                {
                  translate: "0px 0",
                },
              ],
              {
                id: "cs-tab",
                pseudoElement: vertical ? "::before" : "::after",
                duration: 185 / studio.speed(),
                easing: studio.curve(),
              },
              "layout",
              true,
            );
            track(el, {
              animation,
              dx,
              cancel: () => animation.cancel(),
            });
          } catch {}
        } else if (enter) animate(el, type, 4, 0.85, 155);
        else if (from) {
          const job = spatial.morphElement(el, el, from, to, {
            id: "cs-" + type,
            family: type,
            duration: 205 / studio.speed(),
            easing: studio.curve(),
            maxDx: 320,
            maxDy: 220,
            fromOpacity: 1,
          });
          if (job) track(el, job);
        } else if (type === "history")
          animate(
            el,
            type,
            rapid ? 0 : 5,
            rapid ? 0.94 : 0.78,
            rapid ? 90 : 205,
            rapid ? 0 : Math.min(i * 21, studio.stagger(i)),
            owner,
          );
        else {
          const tag = el.tagName;
          if (el.matches("pre,table")) animate(el, type, 0, 0.96, 100);
          else if (
            !el.querySelector(
              'a,[href],[role="link"],button,input,select,textarea,code,kbd,samp,var,mark,del,ins,table,pre,.shiki,.hljs,[class*="hljs-"],.token,[data-highlighted],img,svg,video,[contenteditable]',
            )
          ) {
            const title = /^H[1-6]$/.test(tag);
            const tNow = now();
            if (title && tNow - lastHeadingAt < 90) continue;
            if (title) lastHeadingAt = tNow;
            animate(
              el,
              type,
              title ? 4 : tag === "LI" ? 1 : 2,
              title ? 0.84 : 0.91,
              title ? 190 : 130,
            );
          }
        }
      }
    }
    function collect(n) {
      // The live paragraph already has a CSS tail fade. A second compositor layer repaints on every append.
      if (n.matches("[data-streaming]>p")) return;
      if (
        pending.size >= 6 ||
        seen.has(n) ||
        !n.matches(block) ||
        n.closest("pre *,table *,li p,[contenteditable]")
      )
        return;
      seen.add(n);
      pending.add(n);
    }
    function changed(records) {
      if (dead) return;
      for (const rec of records) {
        const target = rec.target;
        if (rec.type === "attributes") {
          if (
            rec.attributeName === "aria-selected" ||
            rec.attributeName === "aria-current"
          ) {
            const strip = target.closest(
              rec.attributeName === "aria-current" ? settingsNav : tabStrip,
            );
            if (strip && !changes.has(strip)) changes.set(strip, target);
          } else if (rec.attributeName === "data-chat-history") {
            const owner = target.closest(session);
            if (owner && waiting.has(owner)) cascades.add(owner);
          } else scan = true;
          continue;
        }
        const streamRoot = target.closest(live);
        if (streamRoot) {
          const owner = streamRoot.closest(session);
          if (owner) waiting.delete(owner);
          if (pressure >= 2 || studio.disabled("stream")) {
            for (const el of playing.keys()) if (!el.isConnected) stop(el);
            continue;
          }
          for (const n of rec.addedNodes)
            if (n.nodeType === 1) {
              collect(n);
              if (pending.size < 6 && !n.matches(block) && n.firstElementChild)
                for (const child of n.querySelectorAll(block)) {
                  collect(child);
                  if (pending.size >= 6) break;
                }
            }
        } else {
          const owner = target.closest(session);
          if (owner && waiting.has(owner) && rec.addedNodes.length)
            cascades.add(owner);
          if (target.closest(card)) {
            // Lexical owns the editor subtree. ResizeObserver covers card height.
            if (
              target.closest(
                '[data-composer-input],[contenteditable],button[class*="_primary"]',
              )
            )
              continue;
            // A text/icon replacement can move neighbours without resizing the card.
            if (target.closest("button")) measureLayout = true;
            else scan = true;
          } else
            for (const node of rec.addedNodes) {
              if (
                node.nodeType === 1 &&
                (node.matches(structure) ||
                  (node.firstElementChild && node.querySelector(structure)))
              ) {
                scan = true;
                break;
              }
            }
        }
        if (
          rec.removedNodes.length &&
          Array.prototype.some.call(
            rec.removedNodes,
            (node) => node.nodeType === 1,
          )
        ) {
          for (const el of playing.keys()) if (!el.isConnected) stop(el);
          for (const el of watched.keys())
            if (!el.isConnected) {
              scan = true;
              break;
            }
        }
      }
      if (
        scan ||
        measureLayout ||
        pending.size ||
        cascades.size ||
        changes.size
      )
        queue();
    }
    const structure = [card, region, session].join(",");
    function filter(r) {
      if (r.attributeName === "aria-current")
        return (
          !studio.disabled("layout") &&
          r.target.matches(settingsNav + " button:not([aria-current])")
        );
      if (r.attributeName === "aria-selected")
        return (
          !studio.disabled("layout") &&
          r.target.matches(
            '[data-conversation-tabs] [role="tab"][aria-selected="false"]',
          )
        );
      if (r.type === "attributes")
        return [
          "data-chat-history",
          "data-conversation-session",
          "data-dockkit-active",
          "data-dockkit-pane-active",
          "data-global-panel",
          "data-sidebar-drawer",
          "data-rightbar-col",
          "data-composer-card",
        ].includes(r.attributeName);
      if (
        !r.target.closest ||
        r.target.closest(
          "pre,code,.csb-usage,.cs-studio,.cs-run-time,.cs-thinking,[data-composer-input],[contenteditable]",
        )
      )
        return false;
      for (const nodes of [r.addedNodes, r.removedNodes])
        for (const n of nodes)
          if (
            n.nodeType === 1 &&
            !n.matches(
              ".cs-thinking,.csb-usage-reel,.csb-usage-digits,.csb-usage-digit,.cs-run-time,.cs-process-star",
            )
          )
            return true;
      return false;
    }
    let local = null,
      primaryScope = null,
      fadeCtrl = null,
      fadeObservers = new Map(),
      signature = "";
    // Every pane can stream at the same time, so the fade tracks all of them.
    // Each root keeps its own observer; a root that leaves the DOM, stops
    // streaming or is replaced is released together with its controller state.
    function syncFadeObserver(records) {
      if (dead || !fadeCtrl) return;
      const streaming = stream?.isStreaming?.() && !studio.blocked("stream") && fadeCtrl.acceptsEdits();
      if (!streaming && fadeObservers.size === 0) return;
      const next = new Set();
      if (streaming && records && typeof env.MutationObserver === "function") {
        for (const root of fadeObservers.keys())
          if (root.isConnected && root.hasAttribute(STREAM_ATTR)) next.add(root);
        for (const record of records) {
          if (record.attributeName === STREAM_ATTR) {
            if (record.target.isConnected && record.target.hasAttribute(STREAM_ATTR))
              next.add(record.target);
          }
          for (const node of record.addedNodes ?? []) {
            if (node.nodeType !== 1 || !node.isConnected) continue;
            if (node.hasAttribute(STREAM_ATTR)) next.add(node);
            if (node.firstElementChild)
              for (const root of node.querySelectorAll(STREAM_SELECTOR)) next.add(root);
          }
        }
      } else if (streaming) {
        for (const root of doc.querySelectorAll(STREAM_SELECTOR)) next.add(root);
      }
      for (const [root, observer] of fadeObservers) {
        if (next.has(root) && root.isConnected) continue;
        if (root.isConnected && fadeCtrl.acceptsEdits()) {
          const tail = observer.takeRecords?.();
          if (tail?.length) fadeCtrl.ingest(root, tail);
        }
        observer.disconnect();
        fadeObservers.delete(root);
        fadeCtrl.clearRoot(root);
      }
      for (const root of next) {
        if (fadeObservers.has(root)) continue;
        if (typeof env.MutationObserver !== "function") {
          fadeCtrl.syncRoot(root);
          continue;
        }
        const observer = new env.MutationObserver((records) => {
          if (dead || fadeObservers.get(root) !== observer) return;
          // A root that left the document or stopped streaming is released here
          // instead of waiting for the next syncFadeObserver(): nothing guarantees
          // that call, and until it happens every mutation inside a settled reply
          // still costs a forward scan — and, for a short reply whose controller
          // state has already been dropped, a full scan that could fade it twice.
          if (!root.isConnected || !root.hasAttribute?.(STREAM_ATTR)) {
            if (root.isConnected) fadeCtrl.ingest(root, records);
            observer.disconnect();
            fadeObservers.delete(root);
            fadeCtrl.clearRoot(root);
            return;
          }
          if (pacedRow(root)?.outside) {
            fadeCtrl.clearRoot(root,{graceful:false});
            return;
          }
          fadeCtrl.ingest(root, records);
        });
        observer.observe(root, {
          childList: true,
          subtree: true,
          characterData: true,
          characterDataOldValue: true,
          // Only the one attribute that decides whether this root is still a
          // streaming root; a filter keeps every other attribute change out of
          // the callback.
          attributes: true,
          attributeFilter: [STREAM_ATTR],
        });
        fadeObservers.set(root, observer);
        fadeCtrl.syncRoot(root);
      }
    }
    function releaseFadeObservers() {
      for (const observer of fadeObservers.values()) observer.disconnect();
      fadeObservers.clear();
    }
    function ensurePrimaryIcons() {
      if (dead || primaryScope) return;
      primaryScope = cse.resources.scope();
      bindPrimaryIcons(
        env,
        domBus,
        primaryScope,
        cseModule.MUTATION_CHILD | cseModule.MUTATION_ATTR,
        cse,
      );
      bindBeforeMatchExpand({ doc, scope: primaryScope });
      bindProcessMotion(doc, primaryScope, studio, cse);
    }
    function configure() {
      ensurePrimaryIcons();
      const next = studio.blocked()
        ? "pause"
        : ["composer", "layout", "history", "stream", "feedback", "sidebar"]
            .filter((k) => !studio.disabled(k))
            .join("|");
      if (signature === next) return;
      signature = next;
      reset();
    }
    function reset() {
      const previous = local;
      local = null;
      previous?.dispose();
      if (frame) cse.cancel(frame);
      frame = 0;
      for (const el of playing.keys()) stop(el);
      changes.clear();
      watched.clear();
      pending.clear();
      cascades.clear();
      ro = null;
      if (dead || studio.blocked()) return;
      pressure = 0;
      local = cse.resources.scope();
      if (!studio.disabled("layout") || !studio.disabled("composer")) {
        ro = local.observer(env.ResizeObserver, layout);
        local.listen(env, "resize", layout);
        local.own(spatial.onLayoutShift(layout));
      }
      if (
        ["layout", "composer", "history", "stream"].some(
          (k) => !studio.disabled(k),
        )
      ) {
        if (!studio.disabled("stream")) {
          fadeCtrl = createStreamFadeController({ env, cse, studio, media });
          if (!fadeCtrl.supported) fadeCtrl = null;
          if (fadeCtrl && cse.attachTelemetry)
            local.own(cse.attachTelemetry("streamFade", fadeCtrl.snapshot));
          local.own(() => {
            releaseFadeObservers();
            fadeCtrl?.dispose();
            fadeCtrl = null;
          });
        }
        local.own(
          domBus.subscribe(
            (record) => record.attributeName === STREAM_ATTR ? !!fadeCtrl : filter(record),
            (records) => {
              if (records.some(r => r.attributeName === STREAM_ATTR)) {
                const layoutRecords = records.filter(r => r.attributeName !== STREAM_ATTR);
                if (layoutRecords.length) changed(layoutRecords);
              } else changed(records);
              if (fadeObservers.size > 0 || stream?.isStreaming?.()) syncFadeObserver(records);
            },
            cseModule.MUTATION_CHILD | cseModule.MUTATION_ATTR,
          ),
        );
        const updateLoad = () => fadeCtrl?.setFrameLoad(stream?.frameLoad?.() ?? pressure);
        if (cse.onMode) local.own(cse.onMode(updateLoad));
        updateLoad();
        if (stream?.subscribe)
          local.own(
            stream.subscribe((e) => {
              pressure = e.backpressure || 0;
              updateLoad();
              syncFadeObserver();
            }),
          );
        refresh();
        syncFadeObserver();
      }
      if (!studio.disabled("feedback"))
        local.listen(
          doc,
          "pointerdown",
          (event) => {
            if (
              event.button !== 0 ||
              event.isPrimary === false ||
              event.defaultPrevented ||
              limited() ||
              !cse.motion.allowDecoration()
            )
              return;
            const el = event.target.closest?.(
              "button:not(:disabled):is(.csp-btn,.csb-theme-toggle,.csb-theme-toggle-btn,[data-composer-card] button,[data-actions-reveal] button,.csb-row-btn,.csb-sec-btn)",
            );
            if (
              !el ||
              !el.animate ||
              playing.has(el) ||
              el.closest(
                '[aria-disabled="true"],[inert],[data-claude-shared-morph="active"],' +
                  rail,
              )
            )
              return;
            const a = cse.motion.animate(
              el,
              [
                {
                  scale: "1",
                },
                {
                  scale: String(1 - 0.035 * studio.force()),
                  offset: 0.32,
                },
                {
                  scale: "1",
                },
              ],
              {
                id: "cs-press",
                duration: 180 / studio.speed(),
                easing: studio.curve(),
              },
              "feedback",
              true,
            );
            track(el, {
              animation: a,
              cancel: () => a.cancel(),
            });
          },
          {
            capture: true,
            passive: true,
          },
        );
    }
    scope.own(() => {
      dead = true;
      primaryScope?.dispose();
      primaryScope = null;
      reset();
    });
    scope.own(studio.subscribe(configure));
    configure();
    return () => scope.dispose();
  }
  return installContinuity;
}
