import { createChatViewport } from "./chatViewport.js";
import { createChatBinding } from "./chatBinding.js";
import { travelBudget, listenForReading } from "./followMotion.js";
import { paneTail } from "./paneTail.js";
export default function initStream(commonModule, cseModule, selectorsModule) {
  const { isZhLocale } = commonModule,
    { RESPONSE_SELECTOR, TAIL_ATTR, nodesMatchSelector } = selectorsModule,
    { MUTATION_ATTR, MUTATION_CHILD } = cseModule,
    STREAM_PHASE_ATTR = "data-claude-stream-phase",
    STREAM_FOLLOW_ATTR = "data-claude-scroll-follow",
    STREAM_REVEAL_ATTR = "data-claude-stream-reveal",
    STREAM_SETTLE_MS = 280,
    REVEAL_MS = 260,
    FOLLOW_OMEGA = 0.022,
    FOLLOW_STALL_MS = 4200,
    MAX_GROWTH_RATE = 6,
    SUSTAIN_FRAMES = 18,
    SUSTAIN_MS = 320,
    STALL_FRAMES = 3,
    RECOVERY_MS = 600,
    PANE_SELECTOR = '[data-slot="main.conversation"], [data-dockkit-pane]',
    SCROLL_SELECTOR = "[data-conversation-scroll]",
    CONTENT_SELECTOR = "[data-conversation-content]",
    SESSION_ATTR = "data-conversation-session",
    RETURN_BUTTON_SELECTOR =
      'button[data-scroll-bottom], button[class*="_toBottom" i], button[class*="scrollToBottom" i], button[class*="scrollBottom" i]',
    RUNNING_SELECTOR = '[data-chat-running]:not([data-chat-running="false"])',
    ROW_SELECTOR = RESPONSE_SELECTOR + ', [data-chat-flow-kind="user"]',
    STRUCTURE_SELECTOR =
      PANE_SELECTOR +
      ", " +
      SCROLL_SELECTOR +
      ", [data-chat-flow-kind], [data-chat-running], [data-chat-turn-spacer]",
    HIDDEN_SELECTOR = '[hidden], [aria-hidden="true"], [data-claude-ghost], [data-csu-closing]',
    PANE_BOUNDARY = PANE_SELECTOR + ", " + HIDDEN_SELECTOR,
    PHASE_ATTRS = new Set([
      "data-chat-running",
      "data-chat-following-tail",
      "data-chat-node-key",
      "data-turn-process-hidden",
      "data-chat-flow-kind",
      "data-chat-group-part",
      "data-conversation-scroll",
      SESSION_ATTR,
    ]),
    PANE_ATTRS = new Set(["data-slot", "data-dockkit-pane"]),
    VISIBILITY_ATTRS = new Set(["hidden", "aria-hidden", "data-claude-ghost", "data-csu-closing"]);
  function containsRunningStatus(env) {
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
    preferences,
    initialLegacyScan = () => {},
    initialFailure = () => {},
    cssCompute = null,
    spatial = null,
  ) {
    const document = env.document,
      tails = new Map(),
      phases = new Map(),
      settleTimers = new Map(),
      revealTimers = new Map(),
      revealed = new WeakSet(),
      scrollerCache = new WeakMap(),
      viewport = createChatViewport(),
      followPoints = new WeakMap(),
      tailValues = new WeakMap(),
      phaseValues = new WeakMap(),
      followValues = new WeakMap(),
      reasonBoxes = new WeakMap(),
      reading = new WeakMap(),
      pinnedHeight = new WeakMap(),
      dirtyPanes = new Set(),
      subscribers = new Set();
    let nativeChat;
    let legacyScan = typeof initialLegacyScan == "function" ? initialLegacyScan : () => {},
      onFailure = typeof initialFailure == "function" ? initialFailure : () => {},
      followButton = null,
      buttonSize = null,
      buttonScroller = null,
      buttonScope = null,
      buttonSession = null,
      preferredPane = null,
      chase = null,
      tailResize = null,
      activeScope = null,
      fullRefresh = !0,
      refreshTask = 0,
      disposed = !1,
      scopeRevision = 0,
      lastPublished = "0|0|0|0|0",
      pressureLevel = 0,
      busySamples = 0,
      healthySamples = 0,
      lastEscalation = -1 / 0,
      mutationAverage = 0,
      lastFlushAt = -1 / 0;
    const nowMs = () => env.performance?.now?.() ?? Date.now(),
      metrics = {
        flushes: 0,
        coalescedChanges: 0,
        promotedRefreshes: 0,
        transitions: 0,
        settleCompleted: 0,
        nativeViewportReads: 0,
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
      boundary = () =>
        cse.guard.boundary("stream", () => {
          try {
            dispose();
          } finally {
            onFailure();
          }
        });
    // Entry constructs the stream before CSE.start resets its guard epoch.
    // Bind a fresh guard for each actual attachment, including re-enable.
    let streamGuard = boundary(),
      suspended = false,
      recovery = null,
      lastBusy = 0;
    function cancelRecovery() {
      if (recovery !== null) env.clearTimeout?.(recovery);
      recovery = null;
    }
    function recoverWhenQuiet() {
      if (
        !pressureLevel ||
        suspended ||
        disposed ||
        recovery !== null ||
        !env.setTimeout ||
        !env.clearTimeout ||
        (cse.motion?.pressure?.() ?? 0) > 0
      )
        return;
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
      for (const Je of phases.values()) Je === "live" ? live++ : Je === "settling" && settling++;
      return {
        live,
        settling,
      };
    }
    function sampleLoad(frameGap = 0, mutations = 0) {
      mutationAverage = mutations > 0 ? mutationAverage * 0.7 + mutations * 0.3 : mutationAverage * 0.85;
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
        signature = `${live}|${settling}|${tails.size}|${pressureLevel}|${scopeRevision}`;
      if (signature === lastPublished) return;
      lastPublished = signature;
      const event = {
        streaming: live > 0,
        liveScopes: live,
        settlingScopes: settling,
        activeScopes: tails.size,
        backpressure: pressureLevel,
      };
      for (const wt of [...subscribers])
        try {
          wt(event);
        } catch {}
    }
    function relevantMutation(P) {
      if (P.type === "attributes") {
        const attributeName = P.attributeName,
          target = P.target;
        return PHASE_ATTRS.has(attributeName)
          ? !0
          : PANE_ATTRS.has(attributeName)
            ? tails.has(target) ||
              phases.has(target) ||
              target.matches(STRUCTURE_SELECTOR) ||
              (target.childElementCount !== 0 && !!target.querySelector(STRUCTURE_SELECTOR))
            : VISIBILITY_ATTRS.has(attributeName)
              ? target.matches(STRUCTURE_SELECTOR) ||
                (target.childElementCount !== 0 && !!target.querySelector(STRUCTURE_SELECTOR))
              : !1;
      }
      if (P.type === "childList" && P.target.closest?.("pre,code")) return false;
      return P.type !== "childList"
        ? !1
        : (P.target.nodeType === 1 ? P.target : P.target.parentElement)?.closest?.(
              "[data-chat-group-part], [data-chat-flow-kind]",
            )
          ? containsRunningStatus(P.addedNodes) || containsRunningStatus(P.removedNodes)
          : nodesMatchSelector(P.addedNodes, STRUCTURE_SELECTOR) ||
            nodesMatchSelector(P.removedNodes, STRUCTURE_SELECTOR);
    }
    function unmarkTail(P, keepWatch = false) {
      if (!keepWatch) tailResize?.unobserve(P);
      const ve = tailValues.get(P);
      (tailValues.delete(P),
        ve !== void 0 && P.getAttribute(TAIL_ATTR) === ve && P.removeAttribute(TAIL_ATTR));
    }
    function clearPhase(P) {
      reading.delete(P);
      pinnedHeight.delete(P);
      const ve = phaseValues.get(P);
      (phaseValues.delete(P),
        ve !== void 0 && P.getAttribute(STREAM_PHASE_ATTR) === ve && P.removeAttribute(STREAM_PHASE_ATTR),
        clearFollow(P));
    }
    function clearFollow(P) {
      const ve = followValues.get(P);
      (followValues.delete(P),
        ve !== void 0 &&
          P.getAttribute?.(STREAM_FOLLOW_ATTR) === ve &&
          P.removeAttribute(STREAM_FOLLOW_ATTR),
        P.removeAttribute?.("data-cs-reader-anchor"));
    }
    function markFollow(P, ve, native = false) {
      const attribute = P.getAttribute?.(STREAM_FOLLOW_ATTR),
        je = followValues.get(P);
      (attribute != null && attribute !== je) ||
        (followValues.set(P, ve),
        cse.style.attribute(P, STREAM_FOLLOW_ATTR, ve),
        cse.style.toggleAttribute(P, "data-cs-reader-anchor", !native && ve === "detached"));
    }
    function removeButton() {
      const P = followButton;
      ((followButton = null),
        (buttonSize = null),
        (buttonScroller = null),
        (buttonScope = null),
        (buttonSession = null));
      try {
        P?.remove();
      } catch {}
    }
    function stopReveal(P) {
      const ve = revealTimers.get(P);
      (ve !== void 0 && (env.clearTimeout(ve), revealTimers.delete(P)),
        P.getAttribute?.(STREAM_REVEAL_ATTR) === "in" && P.removeAttribute(STREAM_REVEAL_ATTR));
    }
    function reveal(P) {
      if (!P || revealed.has(P)) return;
      if ((revealed.add(P), pressureLevel >= 2)) {
        metrics.backpressureDrops++;
        return;
      }
      const ve = cssCompute ? cssCompute.motionScale() : 1;
      if (ve === 0 || P.hasAttribute?.(STREAM_REVEAL_ATTR)) return;
      (cse.style.attribute(P, STREAM_REVEAL_ATTR, "in"), metrics.revealsTriggered++);
      const Je = Math.max(100, Math.round(REVEAL_MS * Math.min(1.5, ve))),
        timerId = env.setTimeout(() => {
          (revealTimers.delete(P),
            P.getAttribute?.(STREAM_REVEAL_ATTR) === "in" && P.removeAttribute(STREAM_REVEAL_ATTR));
        }, Je);
      revealTimers.set(P, timerId);
    }
    function notifyNativeReveal(P) {
      if (disposed || suspended) return !1;
      if (P && P.nodeType === 1) {
        const ve = revealed.has(P);
        return (reveal(P), !ve && revealed.has(P) ? (metrics.nativeReveals++, !0) : !1);
      }
      return (metrics.nativeReveals++, refreshAll(), !0);
    }
    function stopFollow(P = !1, ve = chase, Je = !1) {
      if (!(!ve || chase !== ve) && ((ve.preserveFollowAttr = Je), ve.resources.dispose(), P)) {
        pinnedHeight.delete(ve.scope);
        metrics.followInterrupted++;
        const je = spatial?.scrollState ? spatial.scrollState(ve.scroller, !0) : null;
        if (je?.userDetached) updateFollow(ve.scroller, je);
      }
    }
    const pageHidden = () => cse.paused?.() || document?.hidden || document?.visibilityState === "hidden";
    function canFollow(P, ve) {
      return (
        !disposed &&
        !pageHidden() &&
        !viewport.current(ve) &&
        phases.get(P) === "live" &&
        P.isConnected &&
        P.matches(PANE_SELECTOR) &&
        !P.closest(HIDDEN_SELECTOR) &&
        belongsToPane(P, ve)
      );
    }
    function contentOwner(P, ve) {
      return ve.closest?.(CONTENT_SELECTOR) || P;
    }
    function validFollow(P) {
      const { scope, scroller, owner, session } = P;
      return (
        canFollow(scope, scroller) &&
        owner.isConnected &&
        owner.getAttribute(SESSION_ATTR) === session &&
        (owner === scope || owner.contains(scroller))
      );
    }
    function startFollow(P, ve) {
      if (!canFollow(ve, P) || document.getSelection?.()?.isCollapsed === false) return;
      reading.delete(ve);
      if ((stopFollow(), (cssCompute ? cssCompute.motionScale() : 1) === 0 || !cse.enabled())) {
        const Vt = Math.max(0, (P.scrollHeight || 0) - (P.clientHeight || 0));
        ((P.scrollTop = Vt),
          cse.geometry?.invalidate?.(),
          spatial?.resetScrollFollow?.(P),
          ve?.isConnected && markFollow(ve, "following"),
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
          session: wt.getAttribute(SESSION_ATTR),
          resources: je,
          preserveFollowAttr: !1,
        };
      ((chase = dt),
        je.own(() => {
          (chase === dt && ((chase = null), dt.preserveFollowAttr || clearFollow(ve)),
            dt.frame && cse.cancel(dt.frame),
            (dt.frame = 0));
        }));
      const aa = () => streamGuard.run(() => stopFollow(!0, dt)),
        fa = () =>
          streamGuard.run(() => {
            (!cse.enabled() || !validFollow(dt)) && stopFollow(!1, dt);
          });
      (je.listen(P, "pointerdown", aa, {
        passive: !0,
      }),
        je.listen(P, "touchstart", aa, {
          passive: !0,
        }),
        je.listen(document, "visibilitychange", fa),
        je.listen(env, "claude-suite:prefs", fa),
        je.listen(env, "pagehide", () => stopFollow(!1, dt)));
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
          chase === dt &&
            ((dt.frame = cse.schedulePipeline(
              () =>
                streamGuard.run(() => {
                  if (
                    chase !== dt ||
                    !cse.enabled() ||
                    !validFollow(dt) ||
                    document.getSelection?.()?.isCollapsed === false
                  )
                    return null;
                  const Vt = cse.geometry?.scroll ? cse.geometry.scroll(P) : null,
                    top = Math.max(0, Vt ? Vt.top : P.scrollTop || 0),
                    clientHeight = Math.max(120, Vt ? Vt.clientHeight : P.clientHeight || 600),
                    rn = Math.max(0, Vt ? Vt.height : P.scrollHeight || 0),
                    targetTop = Math.max(0, rn - clientHeight),
                    scale = cssCompute ? cssCompute.motionScale() : 1;
                  return {
                    top,
                    targetTop,
                    clientHeight,
                    t: nowMs(),
                    scale,
                  };
                }, null),
              (Vt) => {
                if (!Vt || chase !== dt) return null;
                const { top: At, targetTop, clientHeight, t: ja, scale } = Vt;
                if (Ja !== null && At < Math.min(Ja, targetTop) - 2)
                  return {
                    aborted: !0,
                  };
                if (Ja !== null && xn !== null && Ja > xn + 2 && At <= xn + 0.25 && targetTop - At > 2) {
                  if ((kn++, kn >= STALL_FRAMES))
                    return {
                      nextTop: At,
                      write: !1,
                      done: !0,
                    };
                } else kn = 0;
                if (xn !== null && At > xn + 0.25) lastProgress = ja;
                xn = At;
                const Se = ja - ha,
                  ct = sampleLoad(Se > 0 && Se < 250 ? Se : 0, 0),
                  bt = targetTop - At,
                  gt = xa !== null && targetTop > xa + 1;
                if (
                  (gt && ((lastProgress = ja), (Cn = !0), (Da = 0), (Oa = 0)),
                  scale === 0 || ja - lastProgress >= FOLLOW_STALL_MS)
                )
                  return {
                    nextTop: targetTop,
                    write: Math.abs(targetTop - At) >= 0.25,
                    done: !0,
                  };
                dt.lag = Math.min(1, Math.max(0, bt / (clientHeight * 0.6)));
                const qe = Math.max(4, Math.min(32, Se > 0 ? Se : 16));
                if (xa !== null && Se > 0 && Se < 250) {
                  const ca = Math.max(0, Math.min(MAX_GROWTH_RATE, (targetTop - xa) / qe));
                  va = va * 0.55 + ca * 0.45;
                } else va *= 0.5;
                ((xa = targetTop), (ha = ja));
                const rt = travelBudget(bt, clientHeight, qe, travelRate);
                const land = () => {
                  travelRate = Xt = 0;
                  const observed = tailResize && tails.has(ve);
                  if (observed) pinnedHeight.set(ve, targetTop + clientHeight);
                  const sustain =
                    !observed && Cn && ct < 2 && (gt || (++Da < SUSTAIN_FRAMES && (Oa += qe) < SUSTAIN_MS));
                  if (sustain) metrics.followSustainedFrames++;
                  return { nextTop: targetTop, write: Math.abs(bt) >= 0.25, done: !sustain };
                };
                if (bt <= 2) return land();
                // Preserve subpixel progress on integer scrollTop implementations.
                // Discard it when the host moves independently or the target shrinks.
                const remainder = Ja !== null && Math.abs(Ja - At) < 1 ? Ja - At : 0;

                const It =
                    (FOLLOW_OMEGA / Math.max(0.5, Math.min(1.5, scale))) *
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
                    ? ((oa = rt), (Bt = At + oa), (Xt = oa / qe), metrics.followClampedFrames++)
                    : (Xt = Math.max(0, Math.min(rt / qe, Fa + va))),
                  (travelRate = oa / qe),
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
                  if (chase === dt) {
                    if (((dt.frame = 0), !Vt || !cse.enabled() || !validFollow(dt))) {
                      stopFollow(!1, dt);
                      return;
                    }
                    if (Vt.aborted) {
                      stopFollow(!0, dt);
                      return;
                    }
                    Ja = Vt.nextTop;
                    (Vt.write !== !1 && ((P.scrollTop = Vt.nextTop), cse.geometry?.invalidate?.()),
                      Vt.done
                        ? (stopFollow(!1, dt, !!ve?.isConnected),
                          spatial?.resetScrollFollow?.(P),
                          ve?.isConnected && markFollow(ve, "following"),
                          metrics.followCompleted++)
                        : Tn());
                  }
                }),
            )),
            dt.frame || stopFollow(!1, dt));
        });
      Tn();
    }
    function belongsToPane(P, ve) {
      return (
        ve?.isConnected && ve.matches?.(SCROLL_SELECTOR) && (ve === P || ve.closest?.(PANE_BOUNDARY) === P)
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
        const attribute = ve.owner.getAttribute(SESSION_ATTR);
        return (
          attribute !== ve.session &&
            ((ve.session = attribute),
            pinnedHeight.delete(P),
            spatial?.resetScrollFollow?.(ve.scroller),
            followPoints.delete(P),
            preferredPane === P && (preferredPane = null),
            buttonScope === P && removeButton()),
          ve.scroller
        );
      }
      ve && (scrollerCache.delete(P), followPoints.delete(P), pinnedHeight.delete(P));
      let Je = P.matches?.(SCROLL_SELECTOR) ? P : P.querySelector?.(SCROLL_SELECTOR) || null;
      if (Je && !belongsToPane(P, Je)) {
        Je = null;
        for (const je of P.querySelectorAll(SCROLL_SELECTOR))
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
          session: je.getAttribute(SESSION_ATTR),
        });
      }
      return Je;
    }
    function followPoint(P, ve) {
      const Je = followPoints.get(P);
      if (Je) return Je;
      const je = (xa) => (cse.geometry?.rect ? cse.geometry.rect(xa) : xa?.getBoundingClientRect?.()),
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
      buttonSize = null;
      for (const P of phases.keys()) followPoints.delete(P);
    }
    function updateFollow(P = null, ve = null, prefetched = null) {
      if (
        (chase && (!cse.enabled() || !validFollow(chase)) && stopFollow(),
        disposed ||
          !cse.enabled() ||
          pageHidden() ||
          !spatial ||
          !document?.body ||
          typeof document.createElement != "function" ||
          (!isStreaming() && !followButton))
      ) {
        ((preferredPane = null), removeButton());
        return;
      }
      let Je = null,
        je = null;
      for (const [kt, ha] of phases) {
        if (ha !== "live" || !kt.isConnected || kt.closest(HIDDEN_SELECTOR)) continue;
        const Xt = resolveScroller(kt);
        if (!Xt) {
          clearFollow(kt);
          continue;
        }
        const native = viewport.current(Xt);
        if (native) {
          if (chase?.scroller === Xt) stopFollow();
          const following = native.hasAttribute("data-chat-following-tail");
          // The host also owns the detached reading anchor and return button.
          const state = following ? "following" : "detached";
          if (followValues.get(kt) !== state) {
            markFollow(kt, state, true);
          }
          continue;
        }
        if (chase && chase.scroller === Xt) {
          markFollow(kt, "following");
          continue;
        }
        const xa = ve && P === Xt ? ve : prefetched?.has(Xt) ? prefetched.get(Xt) : spatial.scrollState(Xt),
          hold = reading.get(kt),
          va = !!(xa?.userDetached && xa.remaining > 140),
          growth = xa?.height - pinnedHeight.get(kt);
        if (hold && xa) {
          const top = xa.top ?? Xt.scrollTop;
          if (
            hold.pane === Xt &&
            hold.session === contentOwner(kt, Xt).getAttribute(SESSION_ATTR) &&
            !xa.userDetached &&
            (xa.remaining > 24 || (top <= hold.top && nowMs() < hold.until))
          ) {
            if (xa.remaining > 140 && !kt.querySelector?.(RETURN_BUTTON_SELECTOR)) {
              Je = kt;
              je = Xt;
            }
            markFollow(kt, "detached");
            continue;
          }
          reading.delete(kt);
        }
        // A whole Markdown block can arrive between two scroll samples.
        if (xa && !xa.userDetached && xa.remaining <= 2) pinnedHeight.set(kt, xa.height);
        else pinnedHeight.delete(kt);
        (markFollow(kt, va ? "detached" : "following"),
          P &&
            (P === Xt || P === kt) &&
            (va ? (preferredPane = kt) : preferredPane === kt && (preferredPane = null)),
          !chase &&
            xa &&
            !xa.userDetached &&
            xa.remaining > 2 &&
            (xa.remaining <= 180 || growth >= xa.remaining - 2) &&
            startFollow(Xt, kt),
          va &&
            !kt.querySelector?.(RETURN_BUTTON_SELECTOR) &&
            (!Je || kt === preferredPane) &&
            ((Je = kt), (je = Xt)));
      }
      if (!Je || !je) {
        ((preferredPane = null), removeButton());
        return;
      }
      const wt = followPoint(Je, je);
      if (!wt) {
        removeButton();
        return;
      }
      const dt = isZhLocale(env) ? "正在输出 · 回到最新 ↓" : "Streaming · Follow live ↓";
      if (!followButton || !followButton.isConnected) {
        const button = document.createElement("button");
        ((button.type = "button"),
          (button.className = "cs-stream-follow"),
          button.setAttribute("data-claude-follow-pill", ""));
        const labelSpan = document.createElement("span");
        ((labelSpan.className = "cs-stream-follow-dot"), labelSpan.setAttribute("aria-hidden", "true"));
        const Xt = document.createElement("span");
        ((Xt.textContent = dt),
          button.append(labelSpan, Xt),
          button.addEventListener("click", () =>
            streamGuard.run(() => {
              if (followButton !== button || !canFollow(buttonScope, buttonScroller)) return;
              if (contentOwner(buttonScope, buttonScroller).getAttribute(SESSION_ATTR) !== buttonSession) {
                removeButton();
                return;
              }
              const xa = buttonScroller,
                va = buttonScope;
              (metrics.followTriggered++, removeButton(), startFollow(xa, va));
            }),
          ),
          document.body.appendChild(button),
          (followButton = button));
      } else
        followButton.lastElementChild &&
          followButton.lastElementChild.textContent !== dt &&
          (followButton.lastElementChild.textContent = dt);
      ((buttonScroller = je),
        (buttonScope = Je),
        (buttonSession = contentOwner(Je, je).getAttribute(SESSION_ATTR)));
      let aa = wt.x,
        fa = wt.y;
      if (spatial?.avoidRegions) {
        if (!buttonSize || buttonSize.el !== followButton || buttonSize.text !== dt) {
          const Wt = followButton.offsetWidth || 168,
            Ht = followButton.offsetHeight || 32;
          buttonSize = {
            el: followButton,
            text: dt,
            w: Wt,
            h: Ht,
          };
        }
        const kt = buttonSize.w,
          ha = buttonSize.h,
          Xt = spatial.avoidRegions(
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
      (cse.style.property(followButton, "left", `${aa}px`),
        cse.style.property(followButton, "top", `${fa}px`));
    }
    function cancelSettle(P) {
      const ve = settleTimers.get(P);
      ve !== void 0 && (env.clearTimeout(ve), settleTimers.delete(P));
    }
    function setPhase(pane, phase) {
      if (phase !== "live") {
        if (tails.has(pane)) tailResize?.unobserve(tails.get(pane));
        if (chase?.scope === pane) stopFollow();
        if (preferredPane === pane) preferredPane = null;
      }
      if ((phases.get(pane) || "idle") !== phase) {
        metrics.transitions++;
        // A pane swap can leave all aggregate counts unchanged.
        scopeRevision++;
        if (phase === "idle") phases.delete(pane);
        else phases.set(pane, phase);
      }
      if (phase !== "live") return clearPhase(pane);
      const attribute = pane.getAttribute(STREAM_PHASE_ATTR);
      if (attribute !== null && attribute !== phaseValues.get(pane)) return;
      phaseValues.set(pane, "live");
      cse.style.attribute(pane, STREAM_PHASE_ATTR, "live");
    }
    function markTail(pane, row, state) {
      const attribute = row.getAttribute(TAIL_ATTR),
        owned = tailValues.get(row);
      return attribute !== null && attribute !== owned
        ? (tailValues.delete(row), tails.delete(pane), !1)
        : (tails.set(pane, row),
          tailValues.set(row, state),
          cse.style.attribute(row, TAIL_ATTR, state),
          !0);
    }
    function releasePane(P) {
      (cancelSettle(P),
        chase?.scope === P && stopFollow(!1),
        buttonScope === P && removeButton(),
        followPoints.delete(P),
        scrollerCache.delete(P));
      const ve = tails.get(P);
      (ve && (stopReveal(ve), unmarkTail(ve), tails.delete(P)), setPhase(P, "idle"));
    }
    function resetPanes() {
      stopFollow(!1);
      for (const P of settleTimers.values()) env.clearTimeout(P);
      settleTimers.clear();
      for (const P of revealTimers.keys()) stopReveal(P);
      for (const P of tails.values()) unmarkTail(P);
      tails.clear();
      for (const P of phases.keys()) (followPoints.delete(P), scrollerCache.delete(P), clearPhase(P));
      (phases.clear(), (preferredPane = null), removeButton(), publishState());
    }
    function readPane(pane) {
      if (!pane?.isConnected || pane.closest(HIDDEN_SELECTOR)) return nativeChat?.release(pane);
      // One scope-local snapshot. Hidden rows and nested panes cannot
      // supply the last response, last user or running state for this pane.
      const scroller = resolveScroller(pane);
      const rows = nativeChat?.read(pane, scroller && contentOwner(pane, scroller));
      const view = viewport.resolve(scroller);
      if (view) metrics.nativeViewportReads++;
      // A retained SessionFace is authoritative even during the hidden
      // RunningStatus interval before turn/end. Stale views use DOM signals.
      let running = nativeChat?.running(pane);
      if (running === undefined && !(running = pane.matches(RUNNING_SELECTOR))) {
        const marker = nativeChat
          ? nativeChat.marker(pane, RUNNING_SELECTOR)
          : pane.querySelector(RUNNING_SELECTOR);
        if (marker) {
          running = marker.closest(PANE_BOUNDARY) === pane;
          if (!running)
            for (const node of pane.querySelectorAll(RUNNING_SELECTOR))
              if (node.closest(PANE_BOUNDARY) === pane) {
                running = true;
                break;
              }
        }
      }
      const { last, user } = rows ?? paneTail(pane, ROW_SELECTOR, PANE_BOUNDARY);
      if (running || last || user) return { last, user, running };
    }
    function settlePane(pane, row, sparkEnabled) {
      cancelSettle(pane);
      const scale = cssCompute ? cssCompute.motionScale() : 1;
      if (scale === 0) {
        (setPhase(pane, "idle"), sparkEnabled && markTail(pane, row, "done"));
        return;
      }
      (setPhase(pane, "settling"), sparkEnabled && markTail(pane, row, "settling"));
      const delay = Math.max(80, Math.round(STREAM_SETTLE_MS * Math.min(1.5, scale))),
        timerId = env.setTimeout(() => {
          if ((settleTimers.delete(pane), disposed || phases.get(pane) !== "settling")) return;
          (setPhase(pane, "idle"),
            tails.get(pane) === row &&
              row.isConnected &&
              preferences().replySpark !== !1 &&
              markTail(pane, row, "done"),
            metrics.settleCompleted++,
            publishState());
        }, delay);
      settleTimers.set(pane, timerId);
    }
    function applyPane(pane, state, sparkEnabled) {
      const previousRow = tails.get(pane),
        previousPhase = phases.get(pane) || "idle",
        candidate = state?.last || null;
      // Do not reveal the previous turn again while the new answer has
      // not mounted. An already-matched keyed pair is still checked in DOM order.
      const newerPrompt =
        candidate &&
        state.user &&
        candidate.compareDocumentPosition?.(state.user) & (env.Node?.DOCUMENT_POSITION_FOLLOWING ?? 4);
      const answer = state?.running && newerPrompt ? null : candidate;
      state?.user?.isConnected &&
        cse.style.toggleAttribute(
          state.user,
          "data-cs-steering",
          !!state.user.querySelector?.('[class*="steering-batch"]'),
        );
      if (previousRow && previousRow !== answer) {
        cancelSettle(pane);
        stopReveal(previousRow);
        unmarkTail(previousRow);
        tails.delete(pane);
      }
      if (!state) {
        (cancelSettle(pane), tails.delete(pane), setPhase(pane, "idle"));
        return;
      }
      if (state.running) {
        (cancelSettle(pane),
          setPhase(pane, "live"),
          answer
            ? (reveal(answer),
              sparkEnabled
                ? markTail(pane, answer, "live")
                : (unmarkTail(answer, true), tails.set(pane, answer)))
            : tails.delete(pane));
        if (answer && tails.get(pane) === answer && tailResize) {
          if (viewport.current(scrollerCache.get(pane)?.scroller)) tailResize.unobserve(answer);
          else tailResize.observe(answer);
        }
        return;
      }
      if (!answer) {
        (cancelSettle(pane), tails.delete(pane), setPhase(pane, "idle"));
        return;
      }
      if (newerPrompt) {
        (cancelSettle(pane),
          setPhase(pane, "idle"),
          sparkEnabled ? markTail(pane, answer, "wait") : (unmarkTail(answer), tails.set(pane, answer)));
        return;
      }
      if (previousPhase === "live") {
        settlePane(pane, answer, sparkEnabled);
        return;
      }
      if (previousPhase === "settling" && previousRow === answer) {
        sparkEnabled || unmarkTail(answer);
        return;
      }
      (cancelSettle(pane),
        setPhase(pane, "idle"),
        sparkEnabled ? markTail(pane, answer, "done") : (unmarkTail(answer), tails.set(pane, answer)));
    }
    function flushPanes() {
      refreshTask = 0;
      if (disposed || suspended) return;
      lastFlushAt = nowMs();
      metrics.flushes++;
      sampleLoad(0, 0);
      const dirty = fullRefresh ? null : [...dirtyPanes];
      fullRefresh = false;
      dirtyPanes.clear();
      if (!cse.enabled()) {
        resetPanes();
        legacyScan();
        return;
      }
      nativeChat?.prune();
      const spark = preferences().replySpark !== false;
      const full = !dirty || dirty.some((pane) => !pane.isConnected || !pane.matches(PANE_SELECTOR));
      const snapshots = new Map();
      for (const pane of full ? document.querySelectorAll(PANE_SELECTOR) : dirty) {
        const snapshot = readPane(pane);
        if (snapshot || !full) snapshots.set(pane, snapshot);
      }
      // Read geometry before writes. Updated panes supersede the old phase,
      // including an empty snapshot when the last response disappeared.
      let prefetched = null;
      if (spatial?.scrollState && !pageHidden()) {
        const measure = (pane) => {
          const scroller = resolveScroller(pane);
          if (
            !scroller ||
            viewport.current(scroller) ||
            chase?.scroller === scroller ||
            prefetched?.has(scroller)
          )
            return;
          followPoint(pane, scroller);
          (prefetched ??= new Map()).set(scroller, spatial.scrollState(scroller));
        };
        for (const [pane, snapshot] of snapshots) if (snapshot?.running) measure(pane);
        if (!full)
          for (const [pane, phase] of phases)
            if (
              phase === "live" &&
              !snapshots.has(pane) &&
              pane.isConnected &&
              !pane.closest(HIDDEN_SELECTOR)
            )
              measure(pane);
      }
      if (full) {
        for (const pane of tails.keys()) if (!snapshots.has(pane)) releasePane(pane);
        for (const pane of phases.keys()) if (!snapshots.has(pane)) releasePane(pane);
      }
      for (const [pane, snapshot] of snapshots) applyPane(pane, snapshot, spark);
      updateFollow(null, null, prefetched);
      publishState();
    }
    function scheduleRefresh(P = !1) {
      if (disposed || suspended) return;
      if (!refreshTask) refreshTask = cse.schedule(() => streamGuard.run(flushPanes), P ? "low" : "mixed");
      else if (!P && cse.promote?.(refreshTask)) metrics.promotedRefreshes++;
    }
    function refreshAll() {
      if (!disposed && !suspended) {
        fullRefresh = true;
        dirtyPanes.clear();
        scheduleRefresh(false);
      }
    }
    function onMutations(P) {
      if (disposed || suspended) return;
      (chase && !validFollow(chase) && stopFollow(), refreshTask && metrics.coalescedChanges++);
      const ve = sampleLoad(0, P.length);
      for (let index = 0; !fullRefresh && index < P.length; index++) {
        const wt = P[index];
        let dt = null;
        if (
          (wt.type === "attributes"
            ? PANE_ATTRS.has(wt.attributeName)
              ? (dt = null)
              : (dt = wt.target.closest?.(PANE_SELECTOR) || null)
            : wt.type === "childList" &&
              (nodesMatchSelector(wt.addedNodes, PANE_SELECTOR) ||
                nodesMatchSelector(wt.removedNodes, PANE_SELECTOR) ||
                (dt =
                  (wt.target.nodeType === 1 ? wt.target : wt.target.parentElement)?.closest?.(
                    PANE_SELECTOR,
                  ) || null)),
          !dt)
        ) {
          ((fullRefresh = !0), dirtyPanes.clear());
          break;
        }
        fullRefresh || dirtyPanes.add(dt);
      }
      dirtyPanes.size > 16 && ((fullRefresh = !0), dirtyPanes.clear());
      // Session and run-state transitions must not sit behind background work.
      const Je =
        ve >= 2 &&
        !fullRefresh &&
        nowMs() - lastFlushAt < 32 &&
        !P.some(
          (record) => record.attributeName === "data-chat-running" || record.attributeName === SESSION_ATTR,
        );
      (Je && metrics.backpressureDrops++, scheduleRefresh(Je));
    }
    function attach(P, host) {
      if (!P || disposed) return () => {};
      activeScope?.dispose();
      suspended = false;
      streamGuard = boundary();
      const ve = cse.resources.scope();
      ((activeScope = ve),
        ve.own(() => {
          activeScope === ve && ((activeScope = null), suspendCore());
        }));
      try {
        if (cse.onActivity) ve.own(cse.onActivity(paused => {
          invalidatePoints();
          if (paused) {
            stopFollow();
            cancelRecovery();
          } else refreshAll();
        }));
        if (host) {
          nativeChat = createChatBinding(host, env, PANE_BOUNDARY, RESPONSE_SELECTOR, (pane) => {
            if (suspended || disposed || !cse.enabled()) return;
            if (!fullRefresh) dirtyPanes.add(pane);
            scheduleRefresh();
          });
          ve.own(() => {
            nativeChat.clear();
            nativeChat = null;
          });
        }
        listenForReading(
          ve,
          env,
          () => {
            if (chase || phases.size !== 1) return chase;
            const scope = phases.keys().next().value;
            return { scope, scroller: resolveScroller(scope) };
          },
          (pane) =>
            streamGuard.run(() => {
              const scope = pane.closest(PANE_BOUNDARY);
              if (phases.get(scope) !== "live" || viewport.current(pane)) return;
              const state = spatial?.scrollState?.(pane);
              if (!state?.userDetached && (state?.top ?? pane.scrollTop) > 0)
                reading.set(scope, {
                  pane,
                  session: contentOwner(scope, pane).getAttribute(SESSION_ATTR),
                  top: state?.top ?? pane.scrollTop,
                  until: nowMs() + 200,
                });
              pinnedHeight.delete(scope);
              if (chase?.scroller === pane) stopFollow(true, chase);
            }),
        );
        // A stationary scroller emits no scroll event when Markdown grows.
        // Watch only live replies. The active spring already samples each frame.
        if (spatial && env.ResizeObserver) {
          tailResize = new env.ResizeObserver(() => {
            if (
              activeScope !== ve ||
              chase ||
              suspended ||
              disposed ||
              document.getSelection?.()?.isCollapsed === false
            )
              return;
            streamGuard.run(() => {
              cse.geometry?.invalidate?.();
              updateFollow();
            });
          });
          ve.own(() => {
            tailResize.disconnect();
            tailResize = null;
          });
        }
        if (cse.onMode)
          ve.own(
            cse.onMode(() => {
              if (!cse.enabled()) {
                nativeChat?.clear();
                stopFollow();
                cancelRecovery();
                pressureLevel = busySamples = healthySamples = mutationAverage = 0;
              }
              refreshAll();
            }),
          );
        if (cse.motion?.onPressure)
          ve.own(
            cse.motion.onPressure((level) => {
              if (level > 0) sampleLoad();
              else if (!level) recoverWhenQuiet();
            }),
          );
        (ve.own(
          P.subscribe(
            (Je) => streamGuard.run(() => relevantMutation(Je), !1),
            (Je) => streamGuard.run(() => onMutations(Je)),
            MUTATION_CHILD | MUTATION_ATTR,
          ),
        ),
          spatial &&
            (ve.own(spatial.onScroll((Je, je) => streamGuard.run(() => updateFollow(Je, je)))),
            ve.own(
              spatial.onLayoutShift(() =>
                streamGuard.run(() => {
                  (invalidatePoints(), updateFollow());
                }),
              ),
            ),
            typeof spatial.onSettle == "function" &&
              ve.own(
                spatial.onSettle(() =>
                  streamGuard.run(() => {
                    (stopFollow(!1), invalidatePoints());
                  }),
                ),
              ),
            ve.own(
              spatial.registerRegion("stream-follow", () =>
                followButton?.isConnected
                  ? cse.geometry?.rect
                    ? cse.geometry.rect(followButton)
                    : followButton.getBoundingClientRect()
                  : null,
              ),
            )));
      } catch (error) {
        return (dispose(), env.console?.warn?.("[claude-suite:cse-stream]", error), () => {});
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
      legacyScan = typeof P == "function" ? P : () => {};
    }
    function setOnFailure(P) {
      onFailure = typeof P == "function" ? P : () => {};
    }
    function snapshot() {
      const { live: liveScopes, settling: settlingScopes } = countPhases();
      return {
        chatBinding: nativeChat?.snapshot(),
        activeScopes: tails.size,
        liveScopes,
        settlingScopes,
        streaming: liveScopes > 0,
        backpressure: pressureLevel,
        activeChase: !!chase,
        followDetached: !!followButton?.isConnected,
        ...metrics,
      };
    }
    function suspendCore() {
      suspended = true;
      cancelRecovery();
      (refreshTask && cse.cancel(refreshTask),
        (refreshTask = 0),
        dirtyPanes.clear(),
        (fullRefresh = !0),
        (pressureLevel = 0),
        (busySamples = 0),
        (healthySamples = 0),
        (mutationAverage = 0),
        resetPanes());
    }
    function dispose() {
      disposed ||
        ((disposed = !0), activeScope ? activeScope.dispose() : suspendCore(), subscribers.clear());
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
      relevant: (P) => streamGuard.run(() => relevantMutation(P), !1),
      change: (P) => streamGuard.run(() => onMutations(P)),
      refresh: () => streamGuard.run(refreshAll),
      attach,
      suspend: () => {
        if (!suspended) activeScope ? activeScope.dispose() : suspendCore();
      },
      subscribe,
      isStreaming,
      getPhase,
      getActiveScopes,
      frameLoad: () => Math.max(pressureLevel, cse.load?.() ?? cse.motion?.pressure?.() ?? 0),
      followLag: (row) => (chase && chase.scope.contains(row) ? chase.lag || 0 : 0),
      watchReasoning(row) {
        const observer = tailResize;
        const box = row.closest?.("[data-step-process]") || row;
        if (!observer || viewport.resolve(row.closest?.(SCROLL_SELECTOR))) return;
        let group = reasonBoxes.get(box);
        if (group?.observer !== observer) {
          observer.observe(box);
          reasonBoxes.set(box, (group = { observer, count: 0 }));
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
      notifyNativeReveal: (P) => streamGuard.run(() => notifyNativeReveal(P), !1),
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
