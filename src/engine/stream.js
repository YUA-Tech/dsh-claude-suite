import { createChatBinding } from "./chatBinding.js";
import { travelBudget, listenForReading } from "./followMotion.js";
import { paneTail } from "./paneTail.js";
export default function initStream(commonModule, cseModule, selectorsModule) {
  const { isZhLocale } = commonModule,
    {
      RESPONSE_SELECTOR,
      TAIL_ATTR,
      nodesMatchSelector,
    } = selectorsModule,
    { MUTATION_ATTR, MUTATION_CHILD } =
      cseModule,
    STREAM_PHASE_ATTR = "data-claude-stream-phase",
    STREAM_FOLLOW_ATTR = "data-claude-scroll-follow",
    STREAM_REVEAL_ATTR = "data-claude-stream-reveal",
    STREAM_SETTLE_MS = 280,
    te = 260,
    I = 0.022,
    FOLLOW_STALL_MS = 4200,
    f = 6,
    X = 18,
    q = 320,
    j = 3,
    RECOVERY_MS = 600,
    s = '[data-slot="main.conversation"], [data-dockkit-pane]',
    h = "[data-conversation-scroll]",
    a = "[data-conversation-content]",
    v = "data-conversation-session",
    r =
      'button[data-scroll-bottom], button[class*="scrollToBottom" i], button[class*="scrollBottom" i]',
    z = '[data-chat-running]:not([data-chat-running="false"])',
    Y = RESPONSE_SELECTOR + ', [data-chat-flow-kind="user"]',
    H = s + ", " + h + ", [data-chat-flow-kind], [data-chat-running]",
    K =
      '[hidden], [aria-hidden="true"], [data-claude-ghost], [data-csu-closing]',
    b = s + ", " + K,
    u = new Set([
      "data-chat-running",
      "data-chat-flow-kind",
      "data-chat-group-part",
      "data-conversation-scroll",
      v,
    ]),
    t = new Set(["data-slot", "data-dockkit-pane"]),
    o = new Set([
      "hidden",
      "aria-hidden",
      "data-claude-ghost",
      "data-csu-closing",
    ]);
  function y(env) {
    for (let index = 0; index < env.length; index++) {
      const c = env[index];
      if (
        c.nodeType === 1 &&
        (c.hasAttribute("data-chat-running") ||
          (c.childElementCount && c.querySelector("[data-chat-running]")))
      )
        return !0;
    }
    return !1;
  }
  function createStreamCore(
    env,
    cse,
    c,
    d = () => {},
    A = () => {},
    R = null,
    Z = null,
  ) {
    const document = env.document,
      T = new Map(),
      phases = new Map(),
      Te = new Map(),
      $e = new Map(),
      et = new WeakSet(),
      scrollerCache = new WeakMap(),
      followPoints = new WeakMap(),
      ne = new WeakMap(),
      $ = new WeakMap(),
      ze = new WeakMap(),
      reasonBoxes = new WeakMap(),
      reading = new WeakMap(),
      pinnedHeight = new WeakMap(),
      at = new Set(),
      subscribers = new Set();
    let nativeChat;
    let Ke = typeof d == "function" ? d : () => {},
      Pe = typeof A == "function" ? A : () => {},
      se = null,
      seSize = null,
      ke = null,
      Oe = null,
      i = null,
      C = null,
      F = null,
      tailResize = null,
      activeScope = null,
      n = !0,
      w = 0,
      disposed = !1,
      lastPublished = "0|0|0|0",
      pressureLevel = 0,
      busySamples = 0,
      healthySamples = 0,
      lastEscalation = -1 / 0,
      mutationAverage = 0,
      we = -1 / 0;
    const nowMs = () => env.performance?.now?.() ?? Date.now(),
      metrics = {
        flushes: 0,
        coalescedChanges: 0,
        promotedRefreshes: 0,
        transitions: 0,
        settleCompleted: 0,
        followTriggered: 0,
        followCompleted: 0,
        followInterrupted: 0,
        followSustainedFrames: 0,
        followClampedFrames: 0,
        revealsTriggered: 0,
        nativeReveals: 0,
        backpressureEscalations: 0,
        backpressureDrops: 0,
      },
      boundary = () => cse.guard.boundary("stream", () => {
        try {
          dispose();
        } finally {
          Pe();
        }
      });
    // Entry constructs the stream before CSE.start resets its guard epoch.
    // Bind a fresh guard for each actual attachment, including re-enable.
    let streamGuard = boundary(), suspended = false, recovery = null, lastBusy = 0;
    function cancelRecovery() {
      if (recovery !== null) env.clearTimeout?.(recovery);
      recovery = null;
    }
    function recoverWhenQuiet() {
      if (!pressureLevel || suspended || disposed || recovery !== null || !env.setTimeout ||
          !env.clearTimeout || (cse.motion?.pressure?.() ?? 0) > 0) return;
      const owner = activeScope;
      const check = () => {
        if (activeScope !== owner || suspended || disposed) return;
        recovery = null;
        if (!pressureLevel || (cse.motion?.pressure?.() ?? 0) > 0) return;
        const remaining = RECOVERY_MS - (nowMs() - lastBusy);
        if (remaining > 0) {
          recovery = env.setTimeout(check, remaining);
          return;
        }
        pressureLevel = busySamples = healthySamples = mutationAverage = 0;
        publishState();
      };
      recovery = env.setTimeout(check, RECOVERY_MS);
    }
    function countPhases() {
      let live = 0,
        settling = 0;
      for (const Je of phases.values())
        Je === "live" ? live++ : Je === "settling" && settling++;
      return {
        live,
        settling,
      };
    }
    function sampleLoad(frameGap = 0, mutations = 0) {
      mutationAverage = mutations > 0
        ? mutationAverage * 0.7 + mutations * 0.3
        : mutationAverage * 0.85;
      const frameLevel = cse.motion?.pressure?.() ?? 0;
      const now = nowMs();
      const previous = pressureLevel;
      // A steady moderate frame load is a floor, not a new overload on every flush.
      if (frameLevel > pressureLevel) {
        pressureLevel = frameLevel;
        busySamples = healthySamples = 0;
      } else if (frameGap > 28 || mutationAverage > 24) {
        healthySamples = 0;
        if (++busySamples >= 2 && pressureLevel < 2) {
          pressureLevel++;
          busySamples = 0;
        }
      } else if (frameGap <= 20 && mutationAverage <= 6) {
        busySamples = 0;
        if (++healthySamples >= 6 && pressureLevel > frameLevel && now - lastEscalation >= RECOVERY_MS) {
          pressureLevel--;
          healthySamples = 0;
        }
      } else busySamples = healthySamples = 0;
      if (pressureLevel > previous) {
        lastEscalation = now;
        metrics.backpressureEscalations++;
      }
      if (frameLevel > 0 || frameGap > 20 || mutationAverage > 6) lastBusy = now;
      if (pressureLevel) recoverWhenQuiet();
      else cancelRecovery();
      if (pressureLevel !== previous) publishState();
      return pressureLevel;
    }
    function publishState() {
      const { live, settling } = countPhases(),
        Je = `${live}|${settling}|${T.size}|${pressureLevel}`;
      if (Je === lastPublished) return;
      lastPublished = Je;
      const je = {
        streaming: live > 0,
        liveScopes: live,
        settlingScopes: settling,
        activeScopes: T.size,
        backpressure: pressureLevel,
      };
      for (const wt of [...subscribers])
        try {
          wt(je);
        } catch {}
    }
    function E(P) {
      if (P.type === "attributes") {
        const attributeName = P.attributeName,
          target = P.target;
        return u.has(attributeName)
          ? !0
          : t.has(attributeName)
            ? T.has(target) ||
              phases.has(target) ||
              target.matches(H) ||
              (target.childElementCount !== 0 && !!target.querySelector(H))
            : o.has(attributeName)
              ? target.matches(H) ||
                (target.childElementCount !== 0 && !!target.querySelector(H))
              : !1;
      }
      if (P.type === "childList" && P.target.closest?.("pre,code")) return false;
      return P.type !== "childList"
        ? !1
        : (P.target.nodeType === 1
              ? P.target
              : P.target.parentElement
            )?.closest?.('[data-chat-group-part], [data-chat-flow-kind]')
          ? y(P.addedNodes) || y(P.removedNodes)
          : nodesMatchSelector(P.addedNodes, H) ||
            nodesMatchSelector(P.removedNodes, H);
    }
    function k(P, keepWatch = false) {
      if (!keepWatch) tailResize?.unobserve(P);
      const ve = ne.get(P);
      (ne.delete(P),
        ve !== void 0 &&
          P.getAttribute(TAIL_ATTR) === ve &&
          P.removeAttribute(TAIL_ATTR));
    }
    function oe(P) {
      reading.delete(P);
      pinnedHeight.delete(P);
      const ve = $.get(P);
      ($.delete(P),
        ve !== void 0 &&
          P.getAttribute(STREAM_PHASE_ATTR) === ve &&
          P.removeAttribute(STREAM_PHASE_ATTR),
        pe(P));
    }
    function pe(P) {
      const ve = ze.get(P);
      (ze.delete(P),
        ve !== void 0 &&
          P.getAttribute?.(STREAM_FOLLOW_ATTR) === ve &&
          P.removeAttribute(STREAM_FOLLOW_ATTR),
        P.removeAttribute?.("data-cs-reader-anchor"));
    }
    function ee(P, ve) {
      const attribute = P.getAttribute?.(STREAM_FOLLOW_ATTR),
        je = ze.get(P);
      (attribute != null && attribute !== je) ||
        (ze.set(P, ve),
        cse.style.attribute(P, STREAM_FOLLOW_ATTR, ve),
        cse.style.toggleAttribute(P, "data-cs-reader-anchor", ve === "detached"));
    }
    function Fe() {
      const P = se;
      ((se = null), (seSize = null), (ke = null), (Oe = null), (i = null));
      try {
        P?.remove();
      } catch {}
    }
    function tt(P) {
      const ve = $e.get(P);
      (ve !== void 0 && (env.clearTimeout(ve), $e.delete(P)),
        P.getAttribute?.(STREAM_REVEAL_ATTR) === "in" &&
          P.removeAttribute(STREAM_REVEAL_ATTR));
    }
    function S(P) {
      if (!P || et.has(P)) return;
      if ((et.add(P), pressureLevel >= 2)) {
        metrics.backpressureDrops++;
        return;
      }
      const ve = R ? R.motionScale() : 1;
      if (ve === 0 || P.hasAttribute?.(STREAM_REVEAL_ATTR)) return;
      (cse.style.attribute(P, STREAM_REVEAL_ATTR, "in"), metrics.revealsTriggered++);
      const Je = Math.max(100, Math.round(te * Math.min(1.5, ve))),
        timerId = env.setTimeout(() => {
          ($e.delete(P),
            P.getAttribute?.(STREAM_REVEAL_ATTR) === "in" &&
              P.removeAttribute(STREAM_REVEAL_ATTR));
        }, Je);
      $e.set(P, timerId);
    }
    function W(P) {
      if (disposed || suspended) return !1;
      if (P && P.nodeType === 1) {
        const ve = et.has(P);
        return (S(P), !ve && et.has(P) ? (metrics.nativeReveals++, !0) : !1);
      }
      return (metrics.nativeReveals++, refreshAll(), !0);
    }
    function ce(P = !1, ve = F, Je = !1) {
      if (
        !(!ve || F !== ve) &&
        ((ve.preserveFollowAttr = Je), ve.resources.dispose(), P)
      ) {
        pinnedHeight.delete(ve.scope);
        metrics.followInterrupted++;
        const je = Z?.scrollState ? Z.scrollState(ve.scroller, !0) : null;
        if (je?.userDetached) _t(ve.scroller, je);
      }
    }
    const pageHidden = () => document?.hidden || document?.visibilityState === "hidden";
    function canFollow(P, ve) {
      return (
        !disposed &&
        !pageHidden() &&
        phases.get(P) === "live" &&
        P.isConnected &&
        P.matches(s) &&
        !P.closest(K) &&
        belongsToPane(P, ve)
      );
    }
    function contentOwner(P, ve) {
      return ve.closest?.(a) || P;
    }
    function validFollow(P) {
      const { scope, scroller, owner, session } = P;
      return (
        canFollow(scope, scroller) &&
        owner.isConnected &&
        owner.getAttribute(v) === session &&
        (owner === scope || owner.contains(scroller))
      );
    }
    function Q(P, ve) {
      if (!canFollow(ve, P) || document.getSelection?.()?.isCollapsed === false) return;
      reading.delete(ve);
      if ((ce(), (R ? R.motionScale() : 1) === 0 || !cse.enabled())) {
        const Vt = Math.max(0, (P.scrollHeight || 0) - (P.clientHeight || 0));
        ((P.scrollTop = Vt),
          cse.geometry?.invalidate?.(),
          Z?.resetScrollFollow?.(P),
          ve?.isConnected && ee(ve, "following"),
          metrics.followCompleted++);
        return;
      }
      const je = cse.resources.scope(),
        wt = contentOwner(ve, P),
        dt = {
          frame: 0,
          scroller: P,
          scope: ve,
          owner: wt,
          session: wt.getAttribute(v),
          resources: je,
          preserveFollowAttr: !1,
        };
      ((F = dt),
        je.own(() => {
          (F === dt && ((F = null), dt.preserveFollowAttr || pe(ve)),
            dt.frame && cse.cancel(dt.frame),
            (dt.frame = 0));
        }));
      const aa = () => streamGuard.run(() => ce(!0, dt)),
        fa = () =>
          streamGuard.run(() => {
            (!cse.enabled() || !validFollow(dt)) && ce(!1, dt);
          });
      (je.listen(P, "pointerdown", aa, {
          passive: !0,
        }),
        je.listen(P, "touchstart", aa, {
          passive: !0,
        }),
        je.listen(document, "visibilitychange", fa),
        je.listen(env, "claude-suite:prefs", fa),
        je.listen(env, "pagehide", () => ce(!1, dt)));
      let travelRate = 0,
        lastProgress = nowMs(),
        ha = lastProgress,
        Xt = 0,
        xa = null,
        va = 0,
        Ja = null,
        xn = null,
        Cn = !1,
        Da = 0,
        Oa = 0,
        kn = 0;
      const Tn = () =>
        streamGuard.run(() => {
          F === dt &&
            ((dt.frame = cse.schedulePipeline(
              () =>
                streamGuard.run(() => {
                  if (F !== dt || !cse.enabled() || !validFollow(dt) || document.getSelection?.()?.isCollapsed === false) return null;
                  const Vt = cse.geometry?.scroll ? cse.geometry.scroll(P) : null,
                    top = Math.max(0, Vt ? Vt.top : P.scrollTop || 0),
                    clientHeight = Math.max(
                      120,
                      Vt ? Vt.clientHeight : P.clientHeight || 600,
                    ),
                    rn = Math.max(0, Vt ? Vt.height : P.scrollHeight || 0),
                    targetTop = Math.max(0, rn - clientHeight),
                    scale = R ? R.motionScale() : 1;
                  return {
                    top,
                    targetTop,
                    clientHeight,
                    t: nowMs(),
                    scale,
                  };
                }, null),
              (Vt) => {
                if (!Vt || F !== dt) return null;
                const {
                  top: At,
                  targetTop,
                  clientHeight,
                  t: ja,
                  scale,
                } = Vt;
                if (Ja !== null && At < Math.min(Ja, targetTop) - 2)
                  return {
                    aborted: !0,
                  };
                if (
                  Ja !== null &&
                  xn !== null &&
                  Ja > xn + 2 &&
                  At <= xn + 0.25 &&
                  targetTop - At > 2
                ) {
                  if ((kn++, kn >= j))
                    return {
                      nextTop: At,
                      write: !1,
                      done: !0,
                    };
                } else kn = 0;
                if (xn !== null && At > xn + .25) lastProgress = ja;
                xn = At;
                const Se = ja - ha,
                  ct = sampleLoad(Se > 0 && Se < 250 ? Se : 0, 0),
                  bt = targetTop - At,
                  gt = xa !== null && targetTop > xa + 1;
                if (
                  (gt && ((lastProgress = ja), (Cn = !0), (Da = 0), (Oa = 0)),
                  scale === 0 || ja - lastProgress >= FOLLOW_STALL_MS)
                )
                  return (
                    {
                      nextTop: targetTop,
                      write: Math.abs(targetTop - At) >= 0.25,
                      done: !0,
                    }
                  );
                dt.lag = Math.min(1, Math.max(0, bt / (clientHeight * .6)));
                const qe = Math.max(4, Math.min(32, Se > 0 ? Se : 16));
                if (xa !== null && Se > 0 && Se < 250) {
                  const ca = Math.max(0, Math.min(f, (targetTop - xa) / qe));
                  va = va * 0.55 + ca * 0.45;
                } else va *= 0.5;
                ((xa = targetTop), (ha = ja));
                const rt = travelBudget(bt, clientHeight, qe, travelRate);
                const land = () => {
                  travelRate = Xt = 0;
                  const observed = tailResize && T.has(ve);
                  if (observed) pinnedHeight.set(ve, targetTop + clientHeight);
                  const sustain = !observed && Cn && ct < 2 && (gt || (++Da < X && (Oa += qe) < q));
                  if (sustain) metrics.followSustainedFrames++;
                  return {nextTop:targetTop,write:Math.abs(bt)>=0.25,done:!sustain};
                };
                if (bt <= 2) return land();
                // Preserve subpixel progress on integer scrollTop implementations.
                // Discard it when the host moves independently or the target shrinks.
                const remainder = Ja !== null && Math.abs(Ja - At) < 1 ? Ja - At : 0;

                const It =
                    (I / Math.max(0.5, Math.min(1.5, scale))) *
                    (ct >= 2 ? 1.55 : ct === 1 ? 1.25 : 1),
                  Dt = At + remainder - targetTop,
                  Ot = Xt - va,
                  Kt = Math.exp(-It * qe),
                  $t = (Dt + (Ot + It * Dt) * qe) * Kt,
                  Fa = (Ot - It * (Ot + It * Dt) * qe) * Kt;
                let Bt = Math.min(targetTop, Math.max(At, targetTop + $t)),
                  oa = Bt - At;
                return (
                  oa > rt
                    ? ((oa = rt),
                      (Bt = At + oa),
                      (Xt = oa / qe),
                      metrics.followClampedFrames++)
                    : (Xt = Math.max(0, Math.min(rt / qe, Fa + va))),
                  travelRate = oa / qe,
                  targetTop - Bt <= 1.5
                    ? land()
                    : {
                        nextTop: Bt,
                        write: Math.abs(Bt - At) >= 0.25,
                        done: !1,
                      }
                );
              },
              (Vt) =>
                streamGuard.run(() => {
                  if (F === dt) {
                    if (((dt.frame = 0), !Vt || !cse.enabled() || !validFollow(dt))) {
                      ce(!1, dt);
                      return;
                    }
                    if (Vt.aborted) {
                      ce(!0, dt);
                      return;
                    }
                    Ja = Vt.nextTop;
                    (Vt.write !== !1 &&
                      ((P.scrollTop = Vt.nextTop),
                      cse.geometry?.invalidate?.()),
                      Vt.done
                        ? (ce(!1, dt, !!ve?.isConnected),
                          Z?.resetScrollFollow?.(P),
                          ve?.isConnected && ee(ve, "following"),
                          metrics.followCompleted++)
                        : Tn());
                  }
                }),
            )),
            dt.frame || ce(!1, dt));
        });
      Tn();
    }
    function belongsToPane(P, ve) {
      return (
        ve?.isConnected &&
        ve.matches?.(h) &&
        (ve === P || ve.closest?.(b) === P)
      );
    }
    function resolveScroller(P) {
      const ve = scrollerCache.get(P);
      if (
        ve &&
        belongsToPane(P, ve.scroller) &&
        ve.owner.isConnected &&
        (ve.owner === P || ve.owner.contains(ve.scroller))
      ) {
        const attribute = ve.owner.getAttribute(v);
        return (
          attribute !== ve.session &&
            ((ve.session = attribute),
            pinnedHeight.delete(P),
            Z?.resetScrollFollow?.(ve.scroller),
            followPoints.delete(P),
            C === P && (C = null),
            Oe === P && Fe()),
          ve.scroller
        );
      }
      ve && (scrollerCache.delete(P), followPoints.delete(P), pinnedHeight.delete(P));
      let Je = P.matches?.(h) ? P : P.querySelector?.(h) || null;
      if (Je && !belongsToPane(P, Je)) {
        Je = null;
        for (const je of P.querySelectorAll(h))
          if (belongsToPane(P, je)) {
            Je = je;
            break;
          }
      }
      if (Je) {
        const je = contentOwner(P, Je);
        scrollerCache.set(P, {
          scroller: Je,
          owner: je,
          session: je.getAttribute(v),
        });
      }
      return Je;
    }
    function followPoint(P, ve) {
      const Je = followPoints.get(P);
      if (Je) return Je;
      const je = (xa) =>
          cse.geometry?.rect
            ? cse.geometry.rect(xa)
            : xa?.getBoundingClientRect?.(),
        wt = je(ve);
      if (!wt || !(wt.width > 120 && wt.height > 120)) return null;
      const dt = P.querySelector?.("[data-composer-card]"),
        aa = dt ? je(dt) : null,
        fa = Math.round(wt.left + wt.width / 2),
        kt = aa && aa.height > 0 ? aa.top : wt.bottom,
        ha = Math.max(Math.round(wt.top + 16), Math.round(kt - 42)),
        Xt = {
          x: fa,
          y: ha,
        };
      return (followPoints.set(P, Xt), Xt);
    }
    function invalidatePoints() {
      seSize = null;
      for (const P of phases.keys()) followPoints.delete(P);
    }
    function _t(P = null, ve = null, prefetched = null) {
      if (
        (F && (!cse.enabled() || !validFollow(F)) && ce(),
        disposed ||
          !cse.enabled() ||
          pageHidden() ||
          !Z ||
          !document?.body ||
          typeof document.createElement != "function" ||
          (!isStreaming() && !se))
      ) {
        ((C = null), Fe());
        return;
      }
      let Je = null,
        je = null;
      for (const [kt, ha] of phases) {
        if (ha !== "live" || !kt.isConnected || kt.closest(K)) continue;
        const Xt = resolveScroller(kt);
        if (!Xt) {
          pe(kt);
          continue;
        }
        if (F && F.scroller === Xt) {
          ee(kt, "following");
          continue;
        }
        const xa =
            ve && P === Xt
              ? ve
              : prefetched?.has(Xt)
                ? prefetched.get(Xt)
                : Z.scrollState(Xt),
          hold = reading.get(kt),
          va = !!(xa?.userDetached && xa.remaining > 140),
          growth = xa?.height - pinnedHeight.get(kt);
        if (hold && xa) {
          const top = xa.top ?? Xt.scrollTop;
          if (hold.pane === Xt && hold.session === contentOwner(kt,Xt).getAttribute(v) &&
              !xa.userDetached && (xa.remaining > 24 || (top <= hold.top && nowMs() < hold.until))) {
            if (xa.remaining > 140 && !kt.querySelector?.(r)) { Je = kt; je = Xt }
            ee(kt, "detached");
            continue;
          }
          reading.delete(kt);
        }
        // A whole Markdown block can arrive between two scroll samples.
        if (xa && !xa.userDetached && xa.remaining <= 2) pinnedHeight.set(kt, xa.height);
        else pinnedHeight.delete(kt);
        (ee(kt, va ? "detached" : "following"),
          P &&
            (P === Xt || P === kt) &&
            (va ? (C = kt) : C === kt && (C = null)),
          !F && xa && !xa.userDetached && xa.remaining > 2 && (xa.remaining <= 180 || growth >= xa.remaining - 2) && Q(Xt, kt),
          va &&
            !kt.querySelector?.(r) &&
            (!Je || kt === C) &&
            ((Je = kt), (je = Xt)));
      }
      if (!Je || !je) {
        ((C = null), Fe());
        return;
      }
      const wt = followPoint(Je, je);
      if (!wt) {
        Fe();
        return;
      }
      const dt = isZhLocale(env)
        ? "正在输出 · 回到最新 ↓"
        : "Streaming · Follow live ↓";
      if (!se || !se.isConnected) {
        const button = document.createElement("button");
        ((button.type = "button"),
          (button.className = "cs-stream-follow"),
          button.setAttribute("data-claude-follow-pill", ""));
        const labelSpan = document.createElement("span");
        ((labelSpan.className = "cs-stream-follow-dot"),
          labelSpan.setAttribute("aria-hidden", "true"));
        const Xt = document.createElement("span");
        ((Xt.textContent = dt),
          button.append(labelSpan, Xt),
          button.addEventListener("click", () =>
            streamGuard.run(() => {
              if (se !== button || !canFollow(Oe, ke)) return;
              if (contentOwner(Oe, ke).getAttribute(v) !== i) {
                Fe();
                return;
              }
              const xa = ke,
                va = Oe;
              (metrics.followTriggered++, Fe(), Q(xa, va));
            }),
          ),
          document.body.appendChild(button),
          (se = button));
      } else
        se.lastElementChild &&
          se.lastElementChild.textContent !== dt &&
          (se.lastElementChild.textContent = dt);
      ((ke = je), (Oe = Je), (i = contentOwner(Je, je).getAttribute(v)));
      let aa = wt.x,
        fa = wt.y;
      if (Z?.avoidRegions) {
        if (!seSize || seSize.el !== se || seSize.text !== dt) {
          const Wt = se.offsetWidth || 168,
            Ht = se.offsetHeight || 32;
          seSize = {
            el: se,
            text: dt,
            w: Wt,
            h: Ht,
          };
        }
        const kt = seSize.w,
          ha = seSize.h,
          Xt = Z.avoidRegions(
            {
              x: wt.x - kt / 2,
              y: wt.y,
              width: kt,
              height: ha,
            },
            "stream-follow",
          );
        ((aa = Math.round(Xt.x + kt / 2)), (fa = Math.round(Xt.y)));
      }
      (cse.style.property(se, "left", `${aa}px`),
        cse.style.property(se, "top", `${fa}px`));
    }
    function cancelSettle(P) {
      const ve = Te.get(P);
      ve !== void 0 && (env.clearTimeout(ve), Te.delete(P));
    }
    function setPhase(P, ve) {
      if (ve !== "live" && T.has(P)) tailResize?.unobserve(T.get(P));
      if (
        (ve !== "live" && (F?.scope === P && ce(), C === P && (C = null)),
        (phases.get(P) || "idle") !== ve &&
          (metrics.transitions++, ve === "idle" ? phases.delete(P) : phases.set(P, ve)),
        ve === "live")
      ) {
        const attribute = P.getAttribute(STREAM_PHASE_ATTR),
          wt = $.get(P);
        (attribute === null || attribute === wt) &&
          ($.set(P, "live"), cse.style.attribute(P, STREAM_PHASE_ATTR, "live"));
      } else oe(P);
    }
    function markTail(P, ve, Je) {
      const attribute = ve.getAttribute(TAIL_ATTR),
        wt = ne.get(ve);
      return attribute !== null && attribute !== wt
        ? (ne.delete(ve), T.delete(P), !1)
        : (T.set(P, ve),
          ne.set(ve, Je),
          cse.style.attribute(ve, TAIL_ATTR, Je),
          !0);
    }
    function releasePane(P) {
      (cancelSettle(P),
        F?.scope === P && ce(!1),
        Oe === P && Fe(),
        followPoints.delete(P),
        scrollerCache.delete(P));
      const ve = T.get(P);
      (ve && (tt(ve), k(ve), T.delete(P)), setPhase(P, "idle"));
    }
    function Ee() {
      ce(!1);
      for (const P of Te.values()) env.clearTimeout(P);
      Te.clear();
      for (const P of $e.keys()) tt(P);
      for (const P of T.values()) k(P);
      T.clear();
      for (const P of phases.keys()) (followPoints.delete(P), scrollerCache.delete(P), oe(P));
      (phases.clear(), (C = null), Fe(), publishState());
    }
    function readPane(P) {
      if (!P?.isConnected || P.closest(K)) return;
      // One scope-local snapshot. Hidden rows and nested panes cannot
      // supply the last response, last user or running state for this pane.
      let running = P.matches(z);
      if (!running) {
        const marker = nativeChat ? nativeChat.marker(P,z) : P.querySelector(z);
        if (marker) {
          running = marker.closest(b) === P;
          if (!running) for (const node of P.querySelectorAll(z))
            if (node.closest(b) === P) { running = true; break; }
        }
      }
      const scroller = nativeChat && resolveScroller(P);
      const {last,user} = nativeChat?.read(P,scroller && contentOwner(P,scroller)) ?? paneTail(P,Y,b);
      if (running || last || user) return {last, user, running};
    }
    function settlePane(P, ve, Je) {
      cancelSettle(P);
      const je = R ? R.motionScale() : 1;
      if (je === 0) {
        (setPhase(P, "idle"), Je && markTail(P, ve, "done"));
        return;
      }
      (setPhase(P, "settling"), Je && markTail(P, ve, "settling"));
      const wt = Math.max(80, Math.round(STREAM_SETTLE_MS * Math.min(1.5, je))),
        timerId = env.setTimeout(() => {
          if ((Te.delete(P), disposed || phases.get(P) !== "settling")) return;
          (setPhase(P, "idle"),
            T.get(P) === ve &&
              ve.isConnected &&
              c().replySpark !== !1 &&
              markTail(P, ve, "done"),
            metrics.settleCompleted++,
            publishState());
        }, wt);
      Te.set(P, timerId);
    }
    function applyPane(P, ve, Je) {
      const je = T.get(P),
        wt = phases.get(P) || "idle",
        dt = ve?.last || null;
      ve?.user?.isConnected &&
        cse.style.toggleAttribute(
          ve.user,
          "data-cs-steering",
          !!ve.user.querySelector?.('[class*="steering-batch"]'),
        );
      if (je && je !== dt) { cancelSettle(P); k(je); T.delete(P); }
      if (!ve) {
        (cancelSettle(P), T.delete(P), setPhase(P, "idle"));
        return;
      }
      if (ve.running) {
        (cancelSettle(P),
          setPhase(P, "live"),
          dt
            ? (S(dt), Je ? markTail(P, dt, "live") : (k(dt,true), T.set(P, dt)))
            : T.delete(P));
        if (dt && T.get(P) === dt && (je !== dt || wt !== "live")) tailResize?.observe(dt);
        return;
      }
      if (!dt) {
        (cancelSettle(P), T.delete(P), setPhase(P, "idle"));
        return;
      }
      if (
        ve.user &&
        dt.compareDocumentPosition(ve.user) & env.Node.DOCUMENT_POSITION_FOLLOWING
      ) {
        (cancelSettle(P), setPhase(P, "idle"), Je ? markTail(P, dt, "wait") : (k(dt), T.set(P, dt)));
        return;
      }
      if (wt === "live") {
        settlePane(P, dt, Je);
        return;
      }
      if (wt === "settling" && je === dt) {
        Je || k(dt);
        return;
      }
      (cancelSettle(P), setPhase(P, "idle"), Je ? markTail(P, dt, "done") : (k(dt), T.set(P, dt)));
    }
    function flushPanes() {
      w = 0;
      if (disposed || suspended) return;
      we = nowMs();
      metrics.flushes++;
      sampleLoad(0,0);
      const dirty = n ? null : [...at];
      n = false;
      at.clear();
      if (!cse.enabled()) {
        Ee();
        Ke();
        return;
      }
      nativeChat?.prune();
      const spark = c().replySpark !== false;
      const full = !dirty || dirty.some(pane => !pane.isConnected || !pane.matches(s));
      const snapshots = new Map();
      for (const pane of full ? document.querySelectorAll(s) : dirty) {
        const snapshot = readPane(pane);
        if (snapshot || !full) snapshots.set(pane,snapshot);
      }
      // Read geometry before writes. Updated panes supersede the old phase,
      // including an empty snapshot when the last response disappeared.
      let prefetched = null;
      if (Z?.scrollState && !pageHidden()) {
        const measure = pane => {
          const scroller = resolveScroller(pane);
          if (!scroller || F?.scroller === scroller || prefetched?.has(scroller)) return;
          followPoint(pane,scroller);
          (prefetched ??= new Map()).set(scroller,Z.scrollState(scroller));
        };
        for (const [pane,snapshot] of snapshots) if (snapshot?.running) measure(pane);
        if (!full) for (const [pane,phase] of phases)
          if (phase === "live" && !snapshots.has(pane) && pane.isConnected && !pane.closest(K))
            measure(pane);
      }
      if (full) {
        for (const pane of T.keys()) if (!snapshots.has(pane)) releasePane(pane);
        for (const pane of phases.keys()) if (!snapshots.has(pane)) releasePane(pane);
      }
      for (const [pane,snapshot] of snapshots) applyPane(pane,snapshot,spark);
      _t(null,null,prefetched);
      publishState();
    }
    function scheduleRefresh(P = !1) {
      if (disposed) return;
      if (!w) w = cse.schedule(() => streamGuard.run(flushPanes), P ? "low" : "mixed");
      else if (!P && cse.promote?.(w)) metrics.promotedRefreshes++;
    }
    function refreshAll() {
      if (!disposed && !suspended) { n = true; at.clear(); scheduleRefresh(false); }
    }
    function onMutations(P) {
      if (disposed || suspended) return;
      (F && !validFollow(F) && ce(), w && metrics.coalescedChanges++);
      const ve = sampleLoad(0, P.length);
      for (let index = 0; !n && index < P.length; index++) {
        const wt = P[index];
        let dt = null;
        if (
          (wt.type === "attributes"
            ? t.has(wt.attributeName)
              ? (dt = null)
              : (dt = wt.target.closest?.(s) || null)
            : wt.type === "childList" &&
              (nodesMatchSelector(wt.addedNodes, s) ||
                nodesMatchSelector(wt.removedNodes, s) ||
                (dt =
                  (wt.target.nodeType === 1
                    ? wt.target
                    : wt.target.parentElement
                  )?.closest?.(s) || null)),
          !dt)
        ) {
          ((n = !0), at.clear());
          break;
        }
        n || at.add(dt);
      }
      at.size > 16 && ((n = !0), at.clear());
      // Session and run-state transitions must not sit behind background work.
      const Je = ve >= 2 && !n && nowMs() - we < 32 &&
        !P.some(record => record.attributeName === "data-chat-running" ||
          record.attributeName === v);
      (Je && metrics.backpressureDrops++, scheduleRefresh(Je));
    }
    function attach(P,host) {
      if (!P || disposed) return () => {};
      activeScope?.dispose();
      suspended = false;
      streamGuard = boundary();
      const ve = cse.resources.scope();
      ((activeScope = ve),
        ve.own(() => {
          activeScope === ve && ((activeScope = null), Ua());
        }));
      try {
        if (host) {
          nativeChat = createChatBinding(host,env,b,RESPONSE_SELECTOR,pane => {
            if (suspended || disposed || !cse.enabled()) return;
            if (!n) at.add(pane);
            scheduleRefresh();
          });
          ve.own(() => { nativeChat.clear(); nativeChat = null });
        }
        listenForReading(ve, env, () => {
          if (F || phases.size !== 1) return F;
          const scope = phases.keys().next().value;
          return {scope, scroller:resolveScroller(scope)};
        }, pane => streamGuard.run(() => {
          const scope = pane.closest(b);
          if (phases.get(scope) !== "live") return;
          const state = Z?.scrollState?.(pane);
          if (!state?.userDetached && (state?.top ?? pane.scrollTop) > 0) reading.set(scope, {
            pane, session:contentOwner(scope,pane).getAttribute(v), top:state?.top ?? pane.scrollTop, until:nowMs()+200
          });
          pinnedHeight.delete(scope);
          if (F?.scroller === pane) ce(true,F);
        }));
        // A stationary scroller emits no scroll event when Markdown grows.
        // Watch only live replies. The active spring already samples each frame.
        if (Z && env.ResizeObserver) {
          tailResize = new env.ResizeObserver(() => {
            if (F || suspended || disposed || document.getSelection?.()?.isCollapsed === false) return;
            streamGuard.run(() => {
              cse.geometry?.invalidate?.();
              _t();
            });
          });
          ve.own(() => {
            tailResize.disconnect();
            tailResize = null;
          });
        }
        if (cse.onMode) ve.own(cse.onMode(() => {
          if (!cse.enabled()) {
            nativeChat?.clear();
            ce();
            cancelRecovery();
            pressureLevel = busySamples = healthySamples = mutationAverage = 0;
          }
          refreshAll();
        }));
        if (cse.motion?.onPressure) ve.own(cse.motion.onPressure(level => {
          if (level > 0) sampleLoad();
          else if (!level) recoverWhenQuiet();
        }));
        (ve.own(
          P.subscribe(
            (Je) => streamGuard.run(() => E(Je), !1),
            (Je) => streamGuard.run(() => onMutations(Je)),
            MUTATION_CHILD | MUTATION_ATTR,
          ),
        ),
          Z &&
            (ve.own(Z.onScroll((Je, je) => streamGuard.run(() => _t(Je, je)))),
            ve.own(
              Z.onLayoutShift(() =>
                streamGuard.run(() => {
                  (invalidatePoints(), _t());
                }),
              ),
            ),
            typeof Z.onSettle == "function" &&
              ve.own(
                Z.onSettle(() =>
                  streamGuard.run(() => {
                    (ce(!1), invalidatePoints());
                  }),
                ),
              ),
            ve.own(
              Z.registerRegion("stream-follow", () =>
                se?.isConnected
                  ? cse.geometry?.rect
                    ? cse.geometry.rect(se)
                    : se.getBoundingClientRect()
                  : null,
              ),
            )));
      } catch (error) {
        return (
          dispose(),
          env.console?.warn?.("[claude-suite:cse-stream]", error),
          () => {}
        );
      }
      refreshAll();
      return ve.dispose;
    }
    function subscribe(P) {
      return (subscribers.add(P), () => subscribers.delete(P));
    }
    function isStreaming() {
      for (const P of phases.values()) if (P === "live") return !0;
      return !1;
    }
    function getPhase(P) {
      return phases.get(P) || "idle";
    }
    function setLegacyScan(P) {
      Ke = typeof P == "function" ? P : () => {};
    }
    function setOnFailure(P) {
      Pe = typeof P == "function" ? P : () => {};
    }
    function snapshot() {
      const { live: liveScopes, settling: settlingScopes } = countPhases();
      return {
        chatBinding: nativeChat?.snapshot(),
        activeScopes: T.size,
        liveScopes,
        settlingScopes,
        streaming: liveScopes > 0,
        backpressure: pressureLevel,
        activeChase: !!F,
        followDetached: !!se?.isConnected,
        ...metrics,
      };
    }
    function Ua() {
      suspended = true;
      cancelRecovery();
      (w && cse.cancel(w),
        (w = 0),
        at.clear(),
        (n = !0),
        (pressureLevel = 0),
        (busySamples = 0),
        (healthySamples = 0),
        (mutationAverage = 0),
        Ee());
    }
    function dispose() {
      disposed || ((disposed = !0), activeScope ? activeScope.dispose() : Ua(), subscribers.clear());
    }
    function getActiveScopes() {
      const P = [];
      for (const [ve, Je] of phases)
        ve.isConnected &&
          P.push({
            scope: ve,
            phase: Je,
            scroller: scrollerCache.get(ve)?.scroller || null,
          });
      return P;
    }
    return {
      relevant: (P) => streamGuard.run(() => E(P), !1),
      change: (P) => streamGuard.run(() => onMutations(P)),
      refresh: () => streamGuard.run(refreshAll),
      attach,
      suspend: () => { if (!suspended) activeScope ? activeScope.dispose() : Ua(); },
      subscribe,
      isStreaming,
      getPhase,
      getActiveScopes,
      frameLoad: () => Math.max(pressureLevel,cse.load?.() ?? cse.motion?.pressure?.() ?? 0),
      followLag: row => F && F.scope.contains(row) ? F.lag || 0 : 0,
      watchReasoning(row) {
        const observer = tailResize;
        const box = row.closest?.("[data-step-process]") || row;
        if (!observer) return;
        let group = reasonBoxes.get(box);
        if (group?.observer !== observer) {
          observer.observe(box);
          reasonBoxes.set(box, group = {observer, count:0});
        }
        group.count++;
        let active = true;
        return () => {
          if (!active) return;
          active = false;
          if (!--group.count && reasonBoxes.get(box) === group) {
            reasonBoxes.delete(box);
            observer.unobserve(box);
          }
        };
      },
      setLegacyScan,
      setOnFailure,
      notifyNativeReveal: (P) => streamGuard.run(() => W(P), !1),
      snapshot,
      dispose,
    };
  }
  return {
    createStreamCore,
    STREAM_PHASE_ATTR,
    STREAM_FOLLOW_ATTR,
    STREAM_REVEAL_ATTR,
    STREAM_SETTLE_MS,
  };
}
