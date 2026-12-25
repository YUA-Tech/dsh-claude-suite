export default function initHistory(
  cseModule,
  selectorsModule,
  domBusModule,
  domIndexModule,
) {
  const { nodesMatchSelector } = selectorsModule,
    { MUTATION_ATTR, MUTATION_CHILD } =
      cseModule,
    { drainObserverRecords } = domBusModule,
    { createDomIndex } = domIndexModule,
    ye =
      '[data-chat-flow-key][data-chat-turn]:is([data-chat-flow-kind="user"], [data-chat-flow-kind="assistant-step"][data-chat-group-part="response"])',
    B = "#root [data-conversation-scroll]",
    J = '[data-chat-history="loading"], [data-chat-history="processing"]',
    m =
      '[data-chat-running]:not([data-chat-running="false"]), [data-chat-motion], ' +
      J +
      ", [data-pending-steering], [data-submission-echo]",
    D =
      '[hidden], [aria-hidden="true"], [data-turn-process-hidden], [data-turn-process-member], [data-claude-ghost], [data-csu-closing]',
    te =
      'details, img, picture, video, audio, iframe, canvas, object, embed, input, textarea, select, [contenteditable]:not([contenteditable="false" i]), [data-pending-steering], [data-submission-echo], [role="dialog"], [role="menu"]',
    I =
      '[data-chat-flow], [data-slot="conversation.chat.flow"], [data-conversation-scroll], [data-chat-flow-key][data-chat-turn]',
    V = 2e3,
    f = "data-cse-history-measured",
    p = "--cse-history-block",
    N = /^\d+$/,
    X = new Set([
      "data-chat-flow",
      "data-slot",
      "data-conversation-scroll",
      "data-chat-flow-key",
      "data-chat-turn",
      "data-chat-flow-kind",
      "data-chat-group-part",
      "hidden",
      "aria-hidden",
      "data-turn-process-hidden",
      "data-turn-process-member",
      "data-claude-ghost",
      "data-csu-closing",
    ]),
    q = new Set([
      "data-conversation-scroll",
      "hidden",
      "aria-hidden",
      "data-claude-ghost",
      "data-csu-closing",
      "data-turn-process-hidden",
      "data-turn-process-member",
    ]),
    j = new Set([
      "hidden",
      "aria-hidden",
      "data-conversation-scroll",
      "data-turn-process-hidden",
      "data-turn-process-member",
      "data-claude-ghost",
      "data-csu-closing",
    ]),
    G = new Set(["block", "flex", "grid", "flow-root"]),
    _ = new Set(["style", "class"]),
    s = [
      "data-chat-running",
      "data-chat-flow",
      "data-slot",
      "data-conversation-scroll",
      "data-claude-ghost",
      "data-csu-closing",
      "data-chat-flow-key",
      "data-chat-turn",
      "data-chat-flow-kind",
      "data-chat-group-part",
      "hidden",
      "aria-hidden",
      "data-turn-process-hidden",
      "data-turn-process-member",
      "open",
      "class",
      "style",
      "data-chat-motion",
      "data-chat-history",
      "data-pending-steering",
      "data-submission-echo",
      "role",
      "contenteditable",
    ];
  function h(v, r) {
    return v.type !== "childList"
      ? !1
      : nodesMatchSelector(v.addedNodes, r) ||
          nodesMatchSelector(v.removedNodes, r);
  }
  function installHistoryLayout(v, r, z, Y, H = null, K = null) {
    const document = v.document,
      u = r.resources.scope();
    let t = !1,
      o = null,
      y = null,
      x = 0,
      L = null,
      l = null,
      c = null,
      d = null,
      A = null,
      R = null,
      Z = 0,
      fe = null,
      T = 0,
      xe = -1,
      Te = !1,
      $e = null,
      et = null;
    // Dirty turns share the same bounded measurement queue as the initial scan.
    // Do not revisit thousands of settled siblings when one response changes.
    const dirty = new Set();
    let settledIndex = null;
    const Qe = new Map(),
      de = createDomIndex((Ce) =>
        r.countLayout(Ce === "hit" ? "layoutScopeHits" : "layoutScopeBuilds"),
      ),
      ne = createDomIndex((Ce) =>
        r.countLayout(Ce === "hit" ? "layoutIndexHits" : "layoutIndexBuilds"),
      ),
      $ = () =>
        !!(
          v.CSS?.supports?.("content-visibility", "auto") &&
          v.CSS?.supports?.("contain-intrinsic-block-size", "auto 100px") &&
          v.ResizeObserver &&
          v.MutationObserver
        ),
      ze = r.guard.boundary("history", () => u.dispose()),
      at = () => {
        if (ze.failed || t || !r.enabled()) return false;
        const mode = Y().historyLayout;
        return (mode === true || mode === "auto") && $();
      };
    function Re() {
      (Z && r.cancel(Z), (Z = 0), (fe = null), (T = 0));
    }
    let Ke = !1;
    function Pe(Ce = !1) {
      settledIndex = null;
      dirty.clear();
      ((Ke = !1), ne.clear(), Ce && (xe = -1), Re());
    }
    function se() {
      (de.clear(), Pe(!0));
    }
    function ke(Ce) {
      const E = Qe.get(Ce);
      if (E) {
        Qe.delete(Ce);
        try {
          L?.unobserve(Ce);
        } finally {
          if (E.value) {
            try {
              Ce.getAttribute(f) === "1" && Ce.removeAttribute(f);
            } finally {
              Ce.style.getPropertyValue(p) === E.value &&
                !Ce.style.getPropertyPriority(p) &&
                Ce.style.removeProperty(p);
            }
            r.countLayout("layoutInvalidated");
          }
        }
      }
    }
    function Oe(Ce) {
      let E,
        k = !1;
      for (const oe of Ce)
        try {
          oe();
        } catch (error) {
          k || ((k = !0), (E = error));
        }
      if (k) throw E;
    }
    function i() {
      dirty.clear();
      settledIndex = null;
      Re();
      let Ce = !1,
        E;
      for (const k of [...Qe.keys()])
        try {
          ke(k);
        } catch (error) {
          Ce || ((Ce = !0), (E = error));
        }
      if (Ce) throw E;
    }
    function C() {
      ne.clear();
      try {
        Oe([
          i,
          () => L?.disconnect(),
          () => l?.disconnect(),
          () => c?.disconnect(),
        ]);
      } finally {
        ((L = l = c = null), (Te = !1), ($e = null), (y = null), (R = null));
      }
    }
    function F() {
      parked = false;
      resetMarkers();
      (x && r.cancel(x), (x = 0));
      const Ce = d,
        E = A,
        k = o;
      ((d = A = o = null),
        Oe([se, C, () => Ce?.(), () => E?.remove(), () => k?.disconnect()]));
    }
    function O(Ce, E) {
      return ze.run(() => {
        try {
          return Ce();
        } catch (error) {
          throw (r.countLayout("layoutErrors"), error);
        }
      }, E);
    }
    // Park work at the source. Only the matching viewport, pressure recovery
    // or visibility restoration can wake it; no retry frames during a fling.
    let parked = false;
    function sliding() {
      // A rail slide uses WAAPI and disables the host grid transition, but the
      // host still keeps data-animating set until its 600 ms fallback timer
      // fires. Do not stay parked after cs-rail-slide-end waiting for that flag:
      // once the suite manages the frame, data-animating no longer means that
      // a host transition is actually running.
      if (y?.closest?.('[data-cs-rail-managed]:is([data-cs-rail-slide],[data-dragging]),[class*="_frame"]:is([data-cs-rail-slide],[data-dragging])'))
        return true;
      const animating = y?.closest?.('[class*="_frame"][data-animating]');
      return !!animating && animating.hasAttribute?.("data-cs-rail-managed") !== true;
    }
    function busy() {
      return document.hidden || document.visibilityState === "hidden" ||
        sliding() ||
        (K?.onScrollIdle && K.isScrollingFast(y)) ||
        (r.motion?.onPressure && r.motion.pressure() >= 2);
    }
    function resume() {
      if (parked && at() && !busy()) {
        parked = false;
        if (fe && !Z) Z = r.schedule(() => O(Me), "low");
        else n();
      }
    }
    function n() {
      if (!at()) return;
      if (busy()) {
        Re();
        parked = true;
        return;
      }
      !x &&
        (x = r.schedule(() => {
          ((x = 0), O(Ue));
        }));
    }
    function w(Ce) {
      return (
        Ce.isConnected &&
        y?.contains(Ce) &&
        Ce.closest("[data-conversation-scroll]") === y &&
        Ce.matches(ye) &&
        Ce.parentElement?.matches(
          '[data-chat-flow], [data-slot="conversation.chat.flow"]',
        ) &&
        !!Ce.closest("[data-chat-flow]") &&
        !Ce.closest(D)
      );
    }
    function M(Ce) {
      const attribute = Ce.getAttribute("data-chat-turn");
      if (!attribute || !N.test(attribute)) return -1;
      const k = Number(attribute);
      return Number.isSafeInteger(k) && k >= 0 ? k : -1;
    }
    function re(Ce) {
      return Ce.isContentEditable || Ce.matches(te) || !!Ce.querySelector(te);
    }
    function he(Ce, rootStyle) {
      for (const [E, k] of [
        ["Top", "firstElementChild"],
        ["Bottom", "lastElementChild"],
      ]) {
        let oe = Ce;
        for (let index = 0; oe && index < 5; index++) {
          const ee = index ? v.getComputedStyle(oe) : rootStyle;
          if (index && parseFloat(ee["margin" + E]) > 0) return !0;
          if (
            ee.display !== "block" ||
            parseFloat(ee["padding" + E]) > 0 ||
            parseFloat(ee["border" + E + "Width"]) > 0
          )
            break;
          oe = oe[k];
        }
      }
      return !1;
    }
    function He(Ce) {
      const E = M(Ce);
      return E >= 0 && E < xe && w(Ce) && !Ce.isContentEditable;
    }
    // The observer below covers every descendant marker in J and m.
    // Cache only descendant probes, never a live stream or ancestor state.
    let loading, running;
    function resetMarkers() {
      loading = running = undefined;
    }
    const De = () => !!y?.closest(J) || (loading ??= !!y?.querySelector(J)),
      Ze = () => !!H?.isStreaming?.() || !!y?.closest(m) ||
        (running ??= !!y?.querySelector(m));
    function Ye(Ce) {
      !l ||
        !y?.isConnected ||
        Te === Ce ||
        ($e && drainObserverRecords(l, $e),
        l.observe(y, {
          subtree: !0,
          childList: !0,
          characterData: Ce,
          attributes: !0,
          attributeFilter: s,
        }),
        (Te = Ce));
    }
    function we() {
      if ((Re(), Ye(!1), !Ke)) {
        Ke = !0;
        for (const [Ce, E] of Qe) {
          if (!E.value && Ce.isConnected) dirty.add(Ce);
          if (!E.value || !Ce.isConnected || !w(Ce) || Ce.isContentEditable) ke(Ce);
        }
      }
    }
    function Me() {
      Z = 0;
      if (busy()) { parked = true; return; }
      if (!at() || !y?.isConnected || De()) {
        i();
        return;
      }
      if (Ze()) {
        we();
        return;
      }
      if (!fe && !dirty.size) return;
      const now = v.performance.now();
      let E = 0,
        k = 0;
      for (
        ;
        (dirty.size || (fe && T < fe.length)) &&
        Qe.size < V &&
        E < 24 &&
        k < 96 &&
        !(k > 0 && k % 4 === 0 && v.performance.now() - now >= 2);
      ) {
        const oe = dirty.size ? dirty.values().next().value : fe[T++];
        dirty.delete(oe);
        (k++,
          !(
            Qe.has(oe) ||
            !He(oe) ||
            re(oe) ||
            oe.hasAttribute(f) ||
            oe.style.getPropertyValue(p)
          ) &&
            (Qe.set(oe, {
              value: null,
            }),
            L.observe(oe),
            E++));
      }
      (dirty.size || (fe && T < fe.length)) && Qe.size < V
        ? (Z = r.schedule(() => O(Me), "low"))
        : finishScan();
    }
    function finishScan() {
      if (fe) settledIndex = fe;
      dirty.clear();
      Re();
      Ye(Qe.size > 0 && !Ze());
    }
    function Ne(Ce) {
      resetMarkers();
      ((y = Ce),
        (Te = !1),
        (L = u.observer(v.ResizeObserver, (E) =>
          O(() => {
            if (!at() || !y?.isConnected || De()) {
              i();
              return;
            }
            if (Ze()) {
              we();
              return;
            }
            if (busy()) {
              // A fling can start between observe() and the first size delivery.
              // Return these few observations to the queue without reading style.
              for (const {target} of E) {
                if (Qe.has(target) && !Qe.get(target).value) {
                  ke(target);
                  if (target.isConnected) dirty.add(target);
                }
              }
              parked = true;
              return;
            }
            const k = [];
            for (const oe of E) {
              const target = oe.target,
                ee = Qe.get(target);
              if (!ee || ee.value) continue;
              if (!He(target) || re(target)) {
                ke(target);
                continue;
              }
              const Fe =
                oe.contentBoxSize?.[0]?.blockSize ?? oe.contentRect.height;
              if (!Number.isFinite(Fe) || Fe < 12 || Fe > 6e4) {
                ke(target);
                continue;
              }
              const computedStyle = v.getComputedStyle(target);
              if (
                computedStyle.contentVisibility !== "visible" ||
                computedStyle.contain !== "none" ||
                computedStyle.writingMode !== "horizontal-tb" ||
                !G.has(computedStyle.display) ||
                (computedStyle.display === "block" && he(target, computedStyle))
              ) {
                ke(target);
                continue;
              }
              if (target.hasAttribute(f) || target.style.getPropertyValue(p)) {
                ke(target);
                continue;
              }
              k.push([target, ee, `${Math.round(Fe * 100) / 100}px`]);
            }
            for (const [oe, pe, ee] of k)
              (L.unobserve(oe),
                (pe.value = ee),
                oe.style.setProperty(p, ee),
                (pe.ownedStyle = oe.getAttribute("style")),
                oe.setAttribute(f, "1"),
                r.countLayout("layoutMeasured"),
                r.countLayout("layoutApplied"));
            if (k.length) Ye(true);
          }),
        )),
        ($e = (E) =>
          O(() => {
            if (!at()) {
              F();
              return;
            }
            let k = !1,
              oe = !1,
              pe = !1;
            for (const ee of E) {
              // Neither text edits nor class/style writes can change the presence
              // of loading or streaming attribute markers.
              if (ee.type === "childList" || (ee.type === "attributes" && !_.has(ee.attributeName)))
                resetMarkers();
              const Fe =
                  ee.target.nodeType === 1
                    ? ee.target
                    : ee.target.parentElement,
                tt = Fe?.closest("[data-chat-flow-key]");
              if (
                (ee.type === "attributes" && X.has(ee.attributeName)
                  ? ((oe = !0), q.has(ee.attributeName) && (pe = !0))
                  : ee.type === "childList" &&
                    (!tt || h(ee, I)) &&
                    ((oe = !0),
                    h(ee, "[data-conversation-scroll]") && (pe = !0)),
                tt && Qe.has(tt))
              ) {
                const S = Qe.get(tt);
                if (
                  ee.type === "attributes" &&
                  ee.attributeName === "style" &&
                  Fe === tt &&
                  S.value &&
                  tt.getAttribute("style") === S.ownedStyle
                )
                  continue;
                ke(tt);
                if (tt.isConnected) dirty.add(tt);
                k = true;
              } else if (tt) {
                if (ee.type === "characterData") continue;
                if (Qe.size < V && M(tt) < xe && dirty.size < V) dirty.add(tt);
                if (dirty.size || ee.type === "childList" || !_.has(ee.attributeName)) k = true;
              } else {
                if (ee.type === "attributes" && _.has(ee.attributeName) &&
                    !(Fe === y && ee.attributeName === "style")) i();
                k = true;
              }
            }
            if ((pe ? se() : oe && Pe(!1), k || oe || pe)) {
              // Live chat edits otherwise query the entire history for a loading
              // marker on every DOM batch. The final stream event schedules Ue.
              if (H?.isStreaming?.()) {
                we();
                return;
              }
              if (De()) {
                i();
                return;
              }
              if (Ze()) {
                we();
                return;
              }
              if (!oe && !pe && dirty.size && (fe || settledIndex) && !busy()) {
                if (!Z && !x) Z = r.schedule(() => O(Me), "low");
              } else n();
            }
          })),
        (l = u.observer(v.MutationObserver, $e)),
        l.observe(y, {
          subtree: !0,
          childList: !0,
          characterData: !1,
          attributes: !0,
          attributeFilter: s,
        }),
        (c = u.observer(v.ResizeObserver, (E) =>
          O(() => {
            const k = E[0]?.contentRect.width;
            if (!Number.isFinite(k)) return;
            const changed = R !== null && Math.abs(k - R) > 0.5;
            R = k;
            if (!changed) return;
            // Keep content-visibility:auto intact on offscreen turns during
            // sidebar/rightbar width changes; contain-intrinsic-block-size:auto
            // self-heals on scroll without forcing a full-chat reflow.
            if (sliding()) {
              parked = true;
              return;
            }
            n();
          }),
        )),
        c.observe(y));
    }
    function Ue() {
      if (busy()) { parked = true; return; }
      if (!at()) {
        F();
        return;
      }
      y && (!y.isConnected || !y.matches(B) || y.closest(D)) && se();
      const Ce = de.read(document, () => {
        const pe = [...document.querySelectorAll(B)].filter((ee) => !ee.closest(D));
        return pe.length === 1 ? pe[0] : null;
      });
      if ((Ce !== y && (C(), Ce && Ne(Ce)), !y)) return;
      if (busy()) { parked = true; return; }
      if (De()) {
        i();
        return;
      }
      if (Ze()) {
        we();
        return;
      }
      const E = ne.read(y, (pe) => {
        const ee = [...pe.querySelectorAll("[data-chat-flow]")].filter(
          (W) => !W.closest(D),
        );
        if (ee.length !== 1) return null;
        const all = ee[0].querySelectorAll(
          ':scope > [data-chat-flow-key][data-chat-turn], :scope > [data-slot="conversation.chat.flow"] > [data-chat-flow-key][data-chat-turn]',
        );
        if (all.length < (Y().historyLayout === "auto" ? 80 : 8) || all.length > 12e3) return null;
        let tt = -1,
          prior = -1;
        for (const W of all) {
          const ce = M(W);
          ce < 0 ||
            (ce > tt
              ? ((prior = tt), (tt = ce))
              : ce < tt && ce > prior && (prior = ce));
        }
        return {
          all,
          prior,
        };
      });
      if (!E) {
        i();
        return;
      }
      Ke = !1;
      const { all: k, prior } = E;
      if (((xe = prior), prior < 0)) {
        i();
        return;
      }
      if (fe === k && Z) return;
      Re();
      if (settledIndex === k) {
        Ye(Qe.size > 0);
        if (dirty.size && !Z) Z = r.schedule(() => O(Me), "low");
        return;
      }
      for (const pe of [...Qe.keys()]) He(pe) || ke(pe);
      (Ye(Qe.size > 0),
        Qe.size < V &&
          ((fe = k), (T = 0), (Z = r.schedule(() => O(Me), "low"))));
    }
    function ut() {
      O(() => {
        if (!at()) {
          F();
          return;
        }
        if ((se(), i(), !A)) {
          ((A = document.createElement("style")),
            (A.textContent =
              '#root [data-conversation-scroll] [data-cse-history-measured="1"]:not([data-claude-tail],[data-streaming],[data-chat-motion],:focus-within):not([hidden]):not([data-turn-process-hidden]):not(.claude-ghost *){content-visibility:auto;contain-intrinsic-block-size:auto var(--cse-history-block);}'),
            document.head.append(A),
            (o = u.observer(v.MutationObserver, ut)));
          const Ce = {
            attributes: !0,
            attributeFilter: [
              "data-theme",
              "data-ds-dark-theme",
              "class",
              "dir",
              "lang",
            ],
          };
          (o.observe(document.documentElement, Ce),
            document.body && o.observe(document.body, Ce),
            (d = z(
              (E) =>
                O(
                  () =>
                    E.type === "attributes"
                      ? (E.attributeName === "contenteditable" &&
                          !!y &&
                          E.target.contains(y)) ||
                        E.attributeName === "data-chat-running" ||
                        j.has(E.attributeName)
                      : E.type !== "childList" ||
                          (y?.isConnected && y.contains(E.target))
                        ? !1
                        : h(E, "[data-conversation-scroll]")
                          ? !0
                          : !!y && !y.isConnected,
                  !1,
                ),
              (E) =>
                O(() => {
                  (E.some((k) => k.attributeName === "contenteditable") && i(),
                    E.some(
                      (k) =>
                        k.type !== "attributes" ||
                        k.attributeName !== "data-chat-running",
                    ) && se(),
                    n());
                }),
              MUTATION_CHILD | MUTATION_ATTR,
            )));
        }
        n();
      });
    }
    function mt() {
      const Ce = Y(),
        E = `${Ce.historyLayout}|${Ce.cseMode}|${Ce.chatFont}|${Ce.readingSize}|${Ce.readingDensity}|${Ce.readingWidth}`;
      E !== et && ((et = E), ut());
    }
    return (
      u.listen(document, "visibilitychange", resume),
      u.listen(v, "cs-rail-slide-end", resume),
      K?.onScrollIdle && u.own(K.onScrollIdle(el => { if (el === y || !y?.isConnected) resume(); })),
      r.motion?.onPressure && u.own(r.motion.onPressure(resume)),
      u.own(() => {
        ((t = !0), F());
      }),
      O(() => {
        (H?.subscribe &&
          u.own(
            H.subscribe(({ streaming: Ce, backpressure: E = 0 }) =>
              O(() => {
                Ce || E >= 2 ? we() : at() && (Ye(Qe.size > 0), n());
              }),
            ),
          ),
          u.listen(v, "claude-suite:prefs", () => O(mt)),
          // Intrinsic size "auto" remembers the last rendered block size.
          // A viewport or font change must not uncontain every historical turn.
          u.listen(v, "resize", n),
          u.listen(document.fonts, "loadingdone", n),
          mt());
      }),
      () => u.dispose()
    );
  }
  return {
    installHistoryLayout,
  };
}
