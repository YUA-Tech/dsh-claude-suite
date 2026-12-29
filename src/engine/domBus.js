import { mutationMask } from "./mutations.js";
import { EXTRA_PANEL_ATTRS } from "./surfaces.js";

export default function initDomBus(cseModule, selectorsModule) {
  const {
      CHAT_FLOW_SELECTOR,
      GHOST_SELECTOR,
      OWN_MUTATION_SELECTOR,
      liveUiElement,
    } = selectorsModule,
    { MUTATION_CHAR } = cseModule,
    observedAttributes = [
      "data-chat-running",
      "data-chat-following-tail",
      "data-chat-node-key",
      "data-process-activity",
      "data-shimmer",
      "data-holding",
      "data-shimmer-text",
      "data-chat-history",
      "data-conversation-session",
      "data-conversation-scroll",
      "data-turn-process-hidden",
      "data-turn-process-member",
      "data-claude-ghost",
      "data-csu-closing",
      "aria-hidden",
      "hidden",
      "inert",
      "data-global-panel",
      "data-claude-global-panel",
      "data-claude-panel-surface",
      "data-testid",
      "role",
      "data-composer-card",
      "data-sidebar-drawer",
      "data-rightbar-col",
      "aria-modal",
      "data-shortcut-modal",
      "data-claude-composer-menu",
      "data-anchor-side",
      "data-anchor-align",
      "aria-expanded",
      "aria-labelledby",
      "contenteditable",
      "data-chat-flow-kind",
      "data-chat-group-part",
      "data-claude-tail",
      "data-slot",
      "data-dockkit-pane",
      "data-dockkit-active",
      "data-active",
      "aria-selected",
      "aria-current",
      "data-dockkit-pane-active",
      "data-rightbar-collapsed",
      "data-plugin-panel",
      "data-files-page",
      ...EXTRA_PANEL_ATTRS,
      "data-state",
      "data-failed",
      "data-claude-shared-morph",
      "data-claude-home-enter",
      "data-streaming",
    ];
  function containsLiveNode(f, p) {
    for (let index = 0; index < f.length; index++) {
      const q = f[index];
      if (!(q.nodeType !== 1 || !liveUiElement(q))) {
        if (q.matches(p)) return !0;
        if (q.childElementCount) {
          const j = q.querySelector(p);
          if (j) {
            if (liveUiElement(j)) return !0;
            for (const G of q.querySelectorAll(p))
              if (liveUiElement(G)) return !0;
          }
        }
      }
    }
    return !1;
  }
  function drainObserverRecords(f, p) {
    if (!f || typeof f.takeRecords != "function") return 0;
    let N = null;
    try {
      N = f.takeRecords();
    } catch {
      N = null;
    }
    return N && N.length > 0 ? (p(N), N.length) : 0;
  }
  function createDomBus(env, cse) {
    const subscriptions = new Set(),
      recordCache = new WeakMap();
    let observer = null,
      observingText = !1,
      activeSubscriptions = null,
      activeMask = 0,
      flushing = !1,
      reconfigurations = 0,
      drainedRecords = 0,
      batchClosest = null,
      lastTextInfo = null;
    function resetSubscriptions() {
      ((activeSubscriptions = null), (activeMask = 0));
    }
    function buildSubscriptionList() {
      if (activeSubscriptions !== null) return;
      activeSubscriptions = [...subscriptions];
      let c = 0;
      for (let index = 0; index < activeSubscriptions.length; index++)
        c |= activeSubscriptions[index].mask;
      activeMask = c;
    }
    function recordInfo(c) {
      let d = recordCache.get(c);
      return (
        d ||
          ((d = {
            target: void 0,
            closest: null,
            structure: null,
          }),
          recordCache.set(c, d)),
        d
      );
    }
    function mutationElement(c) {
      const d = recordInfo(c);
      return (
        d.target === void 0 &&
          (d.target =
            c.target.nodeType === 1 ? c.target : c.target.parentElement),
        d.target
      );
    }
    function cachedClosest(el, selector) {
      if (!el) return null;
      if (!batchClosest) return el.closest(selector);
      let bySel = batchClosest.get(el);
      if (!bySel) {
        bySel = new Map();
        batchClosest.set(el, bySel);
      }
      let hit = bySel.get(selector);
      if (hit === void 0) {
        hit = el.closest(selector);
        bySel.set(selector, hit);
      }
      return hit;
    }
    function recordClosest(c, d) {
      const info = recordInfo(c);
      if (!info.closest) {
        const el = mutationElement(c);
        if (!el) return null;
        // All records on a target share one selector map during dispatch.
        // Structural results still belong to each childList individually.
        if (batchClosest) {
          const hit = cachedClosest(el,d);
          info.closest = batchClosest.get(el);
          return hit;
        }
        info.closest = new Map();
      }
      let hit = info.closest.get(d);
      if (hit === undefined) {
        hit = info.target.closest(d);
        info.closest.set(d,hit);
      }
      return hit;
    }
    function hasElement(c) {
      for (let index = 0; index < c.length; index++) if (c[index].nodeType === 1) return !0;
      return !1;
    }
    function matchesStructure(c, d) {
      if (!mutationElement(c) || recordClosest(c, OWN_MUTATION_SELECTOR))
        return !1;
      if (recordClosest(c, d)) return !0;
      if (
        c.type !== "childList" ||
        (!hasElement(c.addedNodes) && !hasElement(c.removedNodes))
      )
        return !1;
      const R = cse.enabled();
      return (
        containsLiveNode(c.addedNodes, d, R) ||
        containsLiveNode(c.removedNodes, d, R)
      );
    }
    function changesStructure(c, d) {
      const A = recordInfo(c),
        R = (A.structure ??= new Map());
      let Z = R.get(d);
      return (Z !== void 0 || ((Z = matchesStructure(c, d)), R.set(d, Z)), Z);
    }
    function acceptRecord(c) {
      // Skip chat text before allocating record metadata. Other text nodes
      // only need one ancestor lookup per selector per batch, even with CSE enabled.
      if (c.type === "characterData") {
        const parentElement = c.target.parentElement;
        if (!parentElement || cachedClosest(parentElement, CHAT_FLOW_SELECTOR)) return false;
        if (cachedClosest(parentElement, GHOST_SELECTOR)) return false;
        // Text mutations with the same parent share all structural queries in this batch.
        if (lastTextInfo?.target !== parentElement) {
          lastTextInfo = {
            target: parentElement,
            closest: batchClosest.get(parentElement),
            structure: null,
          };
        }
        recordCache.set(c, lastTextInfo);
        return true;
      } else if (!mutationElement(c)) return false;
      if (
        c.type === "attributes" &&
        (c.attributeName === "data-claude-ghost" ||
          c.attributeName === "data-csu-closing")
      )
        return true;
      return !recordClosest(c, GHOST_SELECTOR);
    }
    function dispatch(c) {
      if (!c.length || !subscriptions.size) return;
      buildSubscriptionList();
      const prevCache = batchClosest,
        previousTextInfo = lastTextInfo;
      lastTextInfo = null;
      batchClosest = new Map();
      try {
        cse.dispatch(
          c,
          subscriptions,
          acceptRecord,
          activeSubscriptions,
          activeMask,
        );
      } finally {
        batchClosest = prevCache;
        lastTextInfo = previousTextInfo;
      }
    }
    function flush() {
      if (!observer || flushing) return 0;
      flushing = !0;
      try {
        const c = drainObserverRecords(observer, dispatch);
        return ((drainedRecords += c), c);
      } finally {
        flushing = !1;
      }
    }
    function observeBody(characterData, reconfigure = false) {
      const body = env.document?.body;
      if (!observer || !body) return;
      observer.observe(body, {
        subtree: true,
        childList: true,
        characterData,
        attributes: true,
        attributeFilter: observedAttributes,
      });
      if (reconfigure) reconfigurations++;
      observingText = characterData;
    }
    function subscribe(filter, callback, mask) {
      if (typeof env.MutationObserver != "function" || !env.document?.body)
        return () => {};
      const requestedMask = mutationMask(mask),
        subscription = {
          filter,
          callback,
          type: typeof mask == "string" ? mask : void 0,
          mask: requestedMask,
        };
      (observer && subscriptions.size > 0 && flush(),
        subscriptions.add(subscription),
        resetSubscriptions(),
        buildSubscriptionList());
      const needsText = !!(activeMask & MUTATION_CHAR);
      if (observer) {
        try {
          if (needsText && !observingText) observeBody(true, true);
        } catch (error) {
          subscriptions.delete(subscription);
          resetSubscriptions();
          throw error;
        }
      } else {
        let T;
        try {
          ((T = new env.MutationObserver((xe) => {
            observer !== T || !xe.length || dispatch(xe);
          })),
            (observer = T),
            observeBody(needsText, !1));
        } catch (error) {
          (subscriptions.delete(subscription),
            resetSubscriptions(),
            (observer = null),
            (observingText = !1));
          try {
            T?.disconnect();
          } catch {}
          throw error;
        }
      }
      return () => {
        if (
          subscriptions.has(subscription) &&
          (observer && flush(), !!subscriptions.has(subscription))
        )
          if (
            (subscriptions.delete(subscription),
            resetSubscriptions(),
            subscriptions.size === 0)
          )
            (observer?.disconnect(), (observer = null), (observingText = !1));
          else {
            buildSubscriptionList();
            const T = !!(activeMask & MUTATION_CHAR);
            observingText && !T && observer && observeBody(!1, !0);
          }
      };
    }
    function snapshot() {
      return {
        subscribers: subscriptions.size,
        observingCharData: observingText,
        reconfigurations,
        drainedRecords,
      };
    }
    return {
      subscribe,
      flush,
      snapshot,
      recordInfo,
      mutationElement,
      recordClosest,
      changesStructure,
      get size() {
        return subscriptions.size;
      },
    };
  }
  return {
    drainObserverRecords,
    createDomBus,
  };
}
