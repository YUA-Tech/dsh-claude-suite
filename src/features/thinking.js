import {
  BLEND_MS,
  DOT_HIDDEN,
  DOT_HUB,
  DOT_MAX,
  advancePhase,
  blendPoses,
  mapProcessActivity,
  poseFor,
  velocityFor,
} from "../engine/cornerDots.js";

export default function initThinking(poseModule, cseModule, numbersModule) {
  const HUB = DOT_HUB;
  const poseOf = poseFor;
  // Skip redraws before the next 30 Hz deadline.
  const FRAME_MIN = 1 / 30,
    MAX_DT = 0.1;
  const BLEND_S = BLEND_MS / 1000;
  return ({
    env: E,
    cse = null,
    domBus = null,
    media = null,
    studio = null,
    prefsStore = null,
  }) => {
    const doc = E.document,
      root = doc && doc.documentElement;
    if (
      !root ||
      typeof doc.querySelector !== "function" ||
      typeof doc.createElementNS !== "function"
    )
      return () => {};
    const AXES = ["cx", "cy", "rx", "ry"],
      NS = "http://www.w3.org/2000/svg",
      ATTR = "data-claude-tail",
      TAIL =
        '[data-chat-flow-kind="assistant-step"][data-chat-group-part="response"]',
      RUN = "[data-chat-running]",
      SEL = TAIL + "," + RUN,
      PROCESS_NODES = SEL + ",[data-step-process],button[data-process-activity]",
      OWNER =
        "[data-conversation-session],[data-dockkit-pane],[data-slot='main.conversation']",
      raf = E.requestAnimationFrame
        ? E.requestAnimationFrame.bind(E)
        : requestAnimationFrame,
      caf = E.cancelAnimationFrame
        ? E.cancelAnimationFrame.bind(E)
        : cancelAnimationFrame;
    const scope =
      typeof cse?.resources?.scope == "function" ? cse.resources.scope() : null;
    const cleanups = [];
    const own = (fn) => {
      if (typeof fn !== "function") return;
      try {
        scope ? scope.own(fn) : cleanups.push(fn);
      } catch {}
    };
    const items = new Map();
    let taskId = 0,
      stride = 1,
      skipped = 0,
      handleTask = 0,
      rafId = 0,
      timer = 0,
      last = null,
      deadline = 0,
      pendingRecs = [],
      disposed = false;
    function syncSessionThinking(conv) {
      if (!conv?.isConnected) return;
      let active = false;
      for (const it of items.values()) {
        if (it.native && it.span?.isConnected && it.conv === conv) {
          active = true;
          break;
        }
      }
      active
        ? conv.setAttribute("data-cs-session-thinking", "1")
        : conv.removeAttribute("data-cs-session-thinking");
    }
    const now = () => E.performance?.now?.() ?? Date.now();
    const policy = () =>
      root.getAttribute("data-claude-cse-motion-policy") || "";
    // 统一运动闸门：优先走 CSE Motion Core（已含策略 / 媒体 / 可见性），否则回退到本地判定
    const gate = () => {
      if (
        disposed ||
        doc.visibilityState === "hidden" ||
        sparkOff() ||
        studio?.blocked("thinking")
      )
        return false;
      const p = policy();
      if (p === "off" || p === "quiet") return false;
      try {
        if (studio) return !cse?.motion?.blocked?.();
        if (typeof cse?.motion?.allowDecoration == "function")
          return !!cse.motion.allowDecoration();
      } catch {}
      let reduced = !1;
      try {
        reduced =
          typeof media?.matches == "function"
            ? !!media.matches("(prefers-reduced-motion: reduce)")
            : !!(E.matchMedia
                ? E.matchMedia("(prefers-reduced-motion: reduce)").matches
                : !1);
      } catch {}
      let mv = 1;
      try {
        const v = parseFloat(
          E.getComputedStyle
            ? E.getComputedStyle(root).getPropertyValue("--motion")
            : "1",
        );
        Number.isFinite(v) && (mv = v);
      } catch {}
      return p !== "off" && p !== "quiet" && !reduced && mv > 0;
    };
    const sparkOff = () =>
      root.getAttribute("data-claude-reply-spark") == "off";
    // Target curve for this indicator: a tool-activity state, or the resting hub.
    function curveOf(it) {
      return it.to === "hub" ? [HUB, HUB, HUB] : poseOf(it.state, it.phase);
    }
    function render(it, motionAllowed = null) {
      // A gate that closes mid-flight must not jump: the resting pose is blended
      // into like any other state, and `blend` is already running.
      const frozen = it.native && it.to !== "hub" && !(motionAllowed ?? gate());
      const target = frozen ? poseOf("default", it.phase) : curveOf(it);
      const ps =
        it.blend >= 1 || !it.from
          ? target
          : blendPoses(it.from, target, it.blend, it.vel);
      const force = studio?.force() ?? 1;
      const scaleForce =
        Number.isFinite(force) && force !== 1
          ? Math.min(1.18, 0.6 + 0.4 * force)
          : 1;
      // Attribute writes are the entire cost of a frame, and most frames do not
      // move a dot by a hundredth of a pixel: a parked indicator, a blend that
      // has finished, or a slow curve at a small dt all produce the same strings.
      // Writing only what changed keeps the DOM quiet instead of re-parsing
      // twelve attributes per indicator per frame.
      const written =
        it.written || (it.written = Array(DOT_MAX * 4).fill(""));
      for (let index = 0; index < DOT_MAX; index++) {
        const point = ps[index] || DOT_HIDDEN,
          d = it.dots[index],
          base = index * 4;
        const p =
          scaleForce !== 1 && point.rx > 0
            ? {
                cx: HUB.cx + (point.cx - HUB.cx) * scaleForce,
                cy: HUB.cy + (point.cy - HUB.cy) * scaleForce,
                rx: HUB.rx + (point.rx - HUB.rx) * scaleForce,
                ry: HUB.ry + (point.ry - HUB.ry) * scaleForce,
              }
            : point;
        const next = [
          p.cx.toFixed(2),
          p.cy.toFixed(2),
          Math.max(0, p.rx).toFixed(2),
          Math.max(0, p.ry).toFixed(2),
        ];
        for (let axis = 0; axis < 4; axis++) {
          const value = next[axis];
          if (written[base + axis] === value) continue;
          written[base + axis] = value;
          d.setAttribute(AXES[axis], value);
        }
      }
      it.poses = ps;
    }
    // hub 是静态位姿：收敛完成后不再重绘，也不再占用帧
    const settled = (it) => it.to === "hub" && it.blend >= 1;
    // Redirect an indicator in place: keep the current point, direction and speed,
    // then let the new curve take over. No node is replaced and the phase restarts
    // from the new curve so the first frame of it is never replayed from zero.
    function retarget(it, next, keepVelocity = true) {
      if (!it || disposed) return false;
      if (next !== "hub" && it.to !== "hub" && it.state === next && it.blend >= 1)
        return false;
      if (next === "hub" && it.to === "hub") return false;
      const current = it.poses || curveOf(it);
      it.from = current;
      // A parked hub has no velocity; a moving curve hands its direction over.
      it.vel =
        keepVelocity && it.to !== "hub" ? velocityFor(it.state, it.phase) : null;
      it.blend = 0;
      it.phase = 0;
      if (next === "hub") {
        it.to = "hub";
      } else {
        it.to = "state";
        it.state = next;
      }
      // Expose the live state for host-side diagnosis and for the visual suite.
      // It is inert metadata: nothing in the stylesheet keys off it.
      it.span?.setAttribute?.("data-cs-corner-state", next);
      return true;
    }
    function step(it, dt, allowed = null) {
      const frozen = it.native && it.to !== "hub" && !(allowed ?? true);
      if (it.to !== "hub" && !frozen)
        it.phase = advancePhase(it.state, it.phase, dt);
      // A parked indicator is already drawn: its phase no longer advances and its
      // blend finished on an earlier frame, so the pose is the one on screen. Only
      // the studio's force scale can change it, and that is compared here instead
      // of redrawn. The frame that completes the blend still renders once.
      const parked = it.to === "hub" && it.blend >= 1;
      if (it.blend < 1) it.blend = Math.min(1, it.blend + dt / BLEND_S);
      const force = studio?.force() ?? 1;
      if (parked && it.force === force) return;
      it.force = force;
      render(it, allowed);
    }
    function stopLoop() {
      // A finished animation must not cancel a queued host DOM update.
      if (disposed && handleTask) {
        try {
          cse?.cancel?.(handleTask);
        } catch {}
        handleTask = 0;
      }
      if (disposed) pendingRecs.length = 0;
      if (taskId) {
        try {
          cse?.cancel?.(taskId);
        } catch {}
        taskId = 0;
      }
      if (rafId) {
        try {
          caf(rafId);
        } catch {}
        rafId = 0;
      }
      if (timer) E.clearTimeout(timer);
      timer = 0;
      last = null;
      deadline = 0;
    }
    function kick() {
      if (disposed || taskId || timer || rafId || !items.size) return;
      const left = deadline * 1000 - now();
      // Sleep between CSE writes. The deadline, not the callback count, defines the phase.
      if (cse?.schedule && E.setTimeout && E.clearTimeout && left > 11) {
        timer = E.setTimeout(
          () => {
            timer = 0;
            enqueue();
          },
          Math.max(1, left - 5),
        );
      } else enqueue();
    }
    function enqueue() {
      if (disposed || !items.size) return;
      if (cse?.schedule) taskId = cse.schedule(tick, "mixed");
      else rafId = raf(tick);
    }
    function tick(ts) {
      taskId = 0;
      rafId = 0;
      if (disposed) return;
      stride = (cse?.motion?.pressure?.() ?? 0) >= 2 ? 2 : 1;
      const t = (Number.isFinite(ts) ? ts : now()) / 1000;
      for (const it of items.values()) if (!it.el.isConnected) unmount(it.el);
      if (!items.size || !gate()) {
        stopLoop();
        return;
      }
      if (last === null) {
        last = t;
        deadline = t + FRAME_MIN;
      }
      if (t + 0.00025 < deadline) {
        kick();
        return;
      }
      // Under severe pressure the host needs the frame more than the indicator
      // needs 60 Hz. Halving the update rate keeps the motion continuous — `last`
      // is not advanced on a skipped frame, so the next step covers both frames —
      // while returning half the attribute writes to the reply that is streaming.
      if (stride > 1 && (skipped = (skipped + 1) % stride)) {
        deadline += FRAME_MIN;
        if (deadline <= t + 0.00025) deadline = t + FRAME_MIN;
        kick();
        return;
      }
      const dt = Math.min(MAX_DT, Math.max(0, t - last));
      last = t;
      deadline += FRAME_MIN;
      if (deadline <= t + 0.00025) deadline = t + FRAME_MIN;
      let pending = false;
      const elapsed = dt * (studio?.speed() || 1);
      for (const it of items.values()) {
        step(it, elapsed, true);
        if (!settled(it)) pending = true;
      }
      if (pending) kick();
      else stopLoop();
    }
    // The host publishes the authoritative process kind on its activity button
    // (in the preceding live [data-step-process] row, or inside [data-chat-running]
    // in synthetic tests). When no tool process is shimmering but a response row
    // is actively streaming, switch to `write`; otherwise rest in `default`.
    function syncActivity(it, activeButton = null, streamingReply = false) {
      if (!it?.native || !it.el?.isConnected || disposed) return;
      const btn =
        activeButton || it.el.querySelector?.("button[data-process-activity]");
      const kind = btn
        ? btn.getAttribute?.("data-process-activity") || null
        : streamingReply
          ? "__stream__"
          : null;
      const nextState = btn
        ? mapProcessActivity(kind) || "think"
        : streamingReply
          ? "write"
          : "default";
      if (kind === it.activity && it.state === nextState && it.to !== "hub")
        return;
      it.activity = kind;
      if (retarget(it, nextState)) kick();
    }
    // Match only a live process in this flow. Never reparent React's own icon.
    function arrange(it) {
      const seat = it.seat,
        owner = it.el.closest(OWNER);
      if (!seat?.isConnected) {
        const prevSlot = it.mark?.parentElement;
        it.mark?.remove();
        if (prevSlot && !prevSlot.querySelector?.(".cs-process-star"))
          prevSlot.removeAttribute?.("data-cs-has-star");
        it.mark = null;
        syncActivity(it);
        return;
      }
      let slot = null,
        procRow = null,
        activeButton = null,
        streamingReply = false,
        row = it.el.previousElementSibling;
      for (let index = 0; row && index < 64; index++, row = row.previousElementSibling) {
        if (
          row.closest(OWNER) !== owner ||
          row.matches(
            '[data-chat-flow-kind="user"],[data-chat-running],[data-turn-tail]',
          )
        )
          break;
        if (
          !streamingReply &&
          row.matches(TAIL) &&
          (row.getAttribute?.(ATTR) === "live" ||
            row.querySelector?.("[data-streaming]"))
        ) {
          streamingReply = true;
        }
        const processes = row.matches("[data-step-process]")
          ? [row]
          : row.querySelectorAll?.("[data-step-process]") || [];
        for (let j = processes.length - 1; j >= 0; j--) {
          const proc = processes[j];
          const button = proc.querySelector("button[data-process-activity]");
          if (
            button?.querySelector('[data-shimmer]:not([data-shimmer="false"])')
          ) {
            if (
              button.closest(
                '[hidden],[inert],[aria-hidden="true"],[data-turn-process-hidden]',
              )
            ) {
              row = null;
              break;
            }
            procRow = proc;
            activeButton = button;
            slot = button.querySelector("[data-step-process-icon]");
            break;
          }
        }
        if (activeButton || !row) break;
      }
      syncActivity(it, activeButton, streamingReply);
      if (slot && it.mark?.parentNode === slot) return;
      const oldSlot = it.mark?.parentElement;
      it.mark?.remove();
      if (oldSlot && !oldSlot.querySelector?.(".cs-process-star"))
        oldSlot.removeAttribute?.("data-cs-has-star");
      it.mark = null;
      if (
        !slot ||
        slot.querySelector(".cs-process-star") ||
        slot.closest("[data-step-process]") !== procRow
      )
        return;
      const mark = doc.createElement("span");
      mark.className = "cs-process-star";
      mark.setAttribute("aria-hidden", "true");
      slot.appendChild(mark);
      slot.setAttribute("data-cs-has-star", "1");
      it.mark = mark;
    }
    function clearClock(it) {
      it.roll?.stop();
      const parent = it.clock?.parentElement;
      it.clock?.remove();
      if (parent && !parent.querySelector?.(".cs-run-time"))
        parent.removeAttribute?.("data-cs-has-clock");
      it.clock = null;
      it.label = null;
    }
    function clock(it) {
      if (
        !it.native ||
        !cse ||
        !studio ||
        studio.blocked("digits") ||
        typeof numbersModule === "undefined"
      ) {
        clearClock(it);
        return;
      }
      const label = it.seat.querySelector(":scope > [data-shimmer]"),
        text = label
          ?.querySelector("[data-shimmer-text]")
          ?.getAttribute("data-shimmer-text");
      if (
        !text ||
        label.querySelector("button,a,input,[role=status],[aria-live]") ||
        text.length > 96 ||
        !/[0-9]/.test(text)
      ) {
        clearClock(it);
        return;
      }
      if (
        it.label === text &&
        it.clock?.isConnected &&
        it.clock.parentElement === label &&
        it.clock.firstChild
      )
        return;
      if (!it.clock?.isConnected || it.clock.parentElement !== label) {
        // Keep the clock baseline only within the same mounted status seat.
        if (it.clock) {
          const old = it.clock.parentElement;
          it.roll?.stop();
          it.clock.remove();
          if (old && !old.querySelector?.(".cs-run-time"))
            old.removeAttribute?.("data-cs-has-clock");
        } else {
          it.clock = doc.createElement("span");
          it.clock.className = "cs-run-time";
          it.clock.setAttribute("aria-hidden", "true");
        }
        label.appendChild(it.clock);
        label.setAttribute("data-cs-has-clock", "1");
        it.roll ??= numbersModule.createUsageNumberRoll(
          cse.motion,
          () => 1 / (studio.speed() || 1),
          cse,
          studio,
          poseModule,
        );
      }
      it.label = text;
      // DSH supplies the entire localized time label. Do not synthesize a clock or progress.
      let count = NaN;
      const dec = !text.includes(":") && /[0-9]+\.[0-9]+/.exec(text);
      if (dec) count = Number(dec[0]);
      else {
        const groups = text.match(/[0-9]+/g);
        count =
          groups && groups.length <= 3
            ? groups.reduce((n, v) => n * 60 + Number(v), 0)
            : NaN;
      }
      it.roll.update(it.clock, count, text, 0, true, "clock");
    }
    function unmount(el) {
      const it = items.get(el);
      if (!it) return;
      items.delete(el);
      if (it.native) {
        clearClock(it);
        const markParent = it.mark?.parentElement;
        it.mark?.remove();
        if (markParent && !markParent.querySelector?.(".cs-process-star"))
          markParent.removeAttribute?.("data-cs-has-star");
      }
      try {
        it.span.remove();
      } catch {}
      if (it.seat && !it.seat.querySelector?.(".cs-thinking"))
        it.seat.removeAttribute?.("data-cs-has-thinking");
      syncSessionThinking(it.conv);
      if (!items.size) stopLoop();
    }
    function mount(el, seat = el) {
      let it = items.get(el);
      if (it) return it;
      const span = doc.createElement("span");
      span.className = "cs-thinking";
      span.setAttribute("aria-hidden", "true");
      span.setAttribute("data-cs-corner-state", seat === el ? "write" : "think");
      const svg = doc.createElementNS(NS, "svg");
      svg.setAttribute("viewBox", "0 0 48 48");
      svg.setAttribute("width", "20");
      svg.setAttribute("height", "20");
      svg.setAttribute("focusable", "false");
      const dots = Array.from({ length: DOT_MAX }, (_unused, dotIdx) => {
        const initDot = dotIdx < 3 ? HUB : DOT_HIDDEN;
        const svgElement = doc.createElementNS(NS, "ellipse");
        svgElement.setAttribute("fill", "currentColor");
        svgElement.setAttribute("cx", initDot.cx.toFixed(2));
        svgElement.setAttribute("cy", initDot.cy.toFixed(2));
        svgElement.setAttribute("rx", initDot.rx.toFixed(2));
        svgElement.setAttribute("ry", initDot.ry.toFixed(2));
        svg.appendChild(svgElement);
        return svgElement;
      });
      span.appendChild(svg);
      seat.appendChild(span);
      seat.setAttribute?.("data-cs-has-thinking", "1");
      it = {
        el,
        seat,
        conv: el.closest?.("[data-conversation-session]") || null,
        span,
        dots,
        native: seat !== el,
        // A live text tail reports streaming output; a running seat starts on the
        // neutral thinking curve until the host names its process activity.
        state: seat === el ? "write" : "think",
        to: "state",
        phase: seat === el ? (Math.random() * 997) % 1 : 0,
        blend: 0,
        from: null,
        vel: null,
        poses: null,
        activity: null,
      };
      items.set(el, it);
      syncSessionThinking(it.conv);
      render(it);
      kick();
      return it;
    }
    function sync(el) {
      if (disposed || !el || !el.isConnected) return;
      if (
        items.get(el)?.native &&
        el.getAttribute("data-chat-running") == null
      ) {
        unmount(el);
        return;
      }
      if (el.matches?.(RUN) && el.getAttribute("data-chat-running") != null) {
        const icon =
            el.querySelector('[class*="_runningIcon"][aria-hidden=true]') ||
            el.querySelector('[class*="_runningIcon"]'),
          seat = icon?.parentElement;
        if (
          !seat ||
          el.matches("[hidden],[inert]") ||
          el.matches(
            "[data-holding],[aria-hidden=true],[data-chat-running=false]",
          ) ||
          sparkOff() ||
          studio?.disabled("thinking")
        ) {
          unmount(el);
          return;
        }
        if (
          seat.parentElement !== el ||
          !seat.matches('[class*="_runningContent"]')
        ) {
          unmount(el);
          return;
        }
        const owner = el.closest(OWNER);
        if (owner)
          for (const other of items.keys())
            if (
              other !== el &&
              !items.get(other).native &&
              owner.contains(other)
            )
              unmount(other);
        if (
          items.has(el) &&
          (items.get(el).seat !== seat ||
            items.get(el).span.parentElement !== seat)
        )
          unmount(el);
        const it = mount(el, seat);
        arrange(it);
        clock(it);
        return;
      }
      const attribute = el.getAttribute(ATTR);
      if (
        attribute === "live" &&
        el
          .closest?.(OWNER)
          ?.querySelector?.(
            '[data-chat-running]:not([data-holding],[aria-hidden=true],[data-chat-running=false]) [data-cs-has-thinking] .cs-thinking',
          )
      ) {
        unmount(el);
        return;
      }
      if (attribute === "live" && !sparkOff() && !studio?.disabled("thinking")) {
        const it = mount(el);
        retarget(it, "write");
        kick();
        return;
      }
      if (attribute === "settling") {
        const it = items.get(el);
        if (it) {
          if (settled(it)) return;
          if (gate()) {
            retarget(it, "hub");
            kick();
          } else unmount(el);
        }
        return;
      }
      unmount(el);
    }
    function processRecords(recs) {
      if (disposed) return;
      let refresh = false;
      for (const r of recs) {
        if (r.attributeName === "data-shimmer") {
          const it = items.get(r.target.closest(RUN));
          if (it) clock(it);
          else refresh = true;
          continue;
        }
        if (
          r.attributeName === "hidden" ||
          r.attributeName === "inert" ||
          r.attributeName === "data-turn-process-hidden" ||
          (r.attributeName === "aria-hidden" &&
            r.target.closest("[data-step-process]"))
        ) {
          if (r.target.matches?.(RUN)) sync(r.target);
          else refresh = true;
          continue;
        }
        if (
          r.attributeName === "data-process-activity" ||
          r.attributeName === "data-streaming"
        ) {
          refresh = true;
          continue;
        }
        if (r.type === "childList" && r.target.closest?.("[data-step-process]"))
          refresh = true;
        if (r.type === "attributes") {
          if (r.attributeName === "data-shimmer-text") {
            const it = items.get(r.target.closest(RUN));
            if (it) clock(it);
          } else {
            sync(r.target);
            if (r.attributeName === ATTR) refresh = true;
          }
          continue;
        }
        for (const n of r.addedNodes || []) {
          if (n.nodeType !== 1) continue;
          if (
            n.matches?.("[data-step-process]") ||
            (n.firstElementChild && n.querySelector?.("[data-step-process]"))
          )
            refresh = true;
          if (n.matches?.(SEL)) sync(n);
          else if (n.firstElementChild)
            for (const el of n.querySelectorAll(SEL)) sync(el);
        }
        const target = r.target;
        const native = target.closest?.(RUN);
        if (native && !target.closest(".cs-run-time,.cs-thinking")) sync(native);
        const mine = items.get(target);
        if (
          mine &&
          !mine.native &&
          !mine.span.isConnected &&
          target.getAttribute(ATTR) === "live" &&
          !sparkOff()
        ) {
          try {
            target.appendChild(mine.span);
            target.setAttribute("data-cs-has-thinking", "1");
          } catch {}
          kick();
        }
        for (const n of r.removedNodes) {
          if (n.nodeType !== 1) continue;
          if (n.isConnected) continue;
          if (
            n.matches?.("[data-step-process]") ||
            (n.firstElementChild && n.querySelector?.("[data-step-process]"))
          )
            refresh = true;
          if (items.has(n)) unmount(n);
          else if (n.firstElementChild)
            for (const el of [...items.keys()]) if (n.contains(el)) unmount(el);
        }
      }
      if (refresh) for (const it of items.values()) if (it.native) arrange(it);
    }
    function handle(recs) {
      if (disposed || !recs?.length || sparkOff() || studio?.disabled("thinking")) return;
      if (!cse?.schedule) {
        processRecords(recs);
        return;
      }
      for (let index = 0; index < recs.length; index++) pendingRecs.push(recs[index]);
      if (!handleTask)
        handleTask = cse.schedule(() => {
          handleTask = 0;
          const batch = pendingRecs;
          pendingRecs = [];
          processRecords(batch);
        }, "mixed");
    }
    const filter = (r) => {
      if (r.type === "attributes") {
        if (
          r.attributeName === "data-process-activity" ||
          r.attributeName === "data-shimmer"
        )
          return (
            items.size > 0 &&
            !!r.target.closest?.(
              "button[data-process-activity]," + RUN + ",[data-step-process]",
            )
          );
        if (r.attributeName === "data-shimmer-text")
          return !!r.target.closest?.(RUN);
        if (
          (r.attributeName === "hidden" ||
            r.attributeName === "inert" ||
            r.attributeName === "data-turn-process-hidden" ||
            r.attributeName === "aria-hidden") &&
          items.size &&
          r.target.closest?.("[data-step-process]")
        )
          return true;
        if (r.attributeName === "data-streaming")
          return items.size > 0 && !!r.target.closest?.(TAIL);
        if (r.attributeName === ATTR)
          return items.has(r.target) || r.target.matches?.(TAIL);
        return (
          [
            "data-chat-running",
            "data-holding",
            "aria-hidden",
            "hidden",
            "inert",
          ].includes(r.attributeName) &&
          (items.has(r.target) || r.target.matches?.(RUN))
        );
      }
      if (r.type !== "childList") return false;
      if (r.target.closest?.("pre,code")) return false;
      const host = r.target.closest?.(
        ".cs-run-time,.cs-thinking,.csb-usage-reel," + RUN,
      );
      if (host) return host.hasAttribute("data-chat-running");
      if (items.has(r.target)) return true;
      // A step body can stream independently of its header.
      const process = r.target.closest?.("[data-step-process],[data-step-process-content],[data-step-process-body],button[data-process-activity]");
      if (items.size && process?.matches?.("[data-step-process],button[data-process-activity]")) return true;
      const selector = items.size ? PROCESS_NODES : SEL;
      for (const n of r.addedNodes || []) {
        if (n.nodeType !== 1 || n.tagName === "PRE" || n.tagName === "CODE") continue;
        if (n.matches?.(selector) || (n.firstElementChild && n.querySelector?.(selector))) return true;
      }
      if (!items.size) return false;
      // Replacing a markdown paragraph need not rescan the process header.
      for (const n of r.removedNodes) {
        if (n.nodeType !== 1) continue;
        if (items.has(n) || n.matches?.("[data-step-process],button[data-process-activity]")) return true;
        if (!n.firstElementChild) continue;
        for (const el of items.keys()) if (n.contains(el)) return true;
        if (n.querySelector?.("[data-step-process],button[data-process-activity]")) return true;
      }
      return !1;
    };
    let off = () => {};
    try {
      if (typeof domBus?.subscribe == "function") {
        const M = typeof cseModule == "object" ? cseModule : null;
        off = domBus.subscribe(
          filter,
          handle,
          (M?.MUTATION_CHILD ?? 1) | (M?.MUTATION_ATTR ?? 2) || 3,
        );
      } else if (typeof E.MutationObserver == "function") {
        const mo = new E.MutationObserver((recs) => {
          try {
            handle(recs.filter(filter));
          } catch {}
        });
        mo.observe(root, {
          subtree: !0,
          childList: !0,
          attributes: !0,
          attributeFilter: [
            ATTR,
            "data-chat-running",
            "data-holding",
            "aria-hidden",
            "hidden",
            "inert",
            "data-turn-process-hidden",
            "data-shimmer-text",
            "data-shimmer",
            "data-process-activity",
            "data-streaming",
          ],
        });
        off = () => mo.disconnect();
      }
    } catch {}
    own(off);
    let disabled = sparkOff() || studio?.disabled("thinking");
    const wake = () => {
      if (disposed) return;
      stopLoop();
      const wasDisabled = disabled;
      disabled = sparkOff() || studio?.disabled("thinking");
      if (disabled) {
        for (const el of items.keys()) unmount(el);
        return;
      }
      if (wasDisabled) for (const el of doc.querySelectorAll(SEL)) sync(el);
      for (const it of items.values())
        if (!it.el.isConnected) unmount(it.el);
        else if (it.native) clock(it);
      if (doc.visibilityState === "hidden") return;
      if (studio && !gate()) {
        for (const it of items.values())
          if (it.blend < 1) step(it, 1, false);
          else if (it.native) render(it);
        return;
      }
      for (const it of items.values())
        if (!settled(it)) {
          kick();
          break;
        }
    };
    if (studio) own(studio.subscribe(wake));
    if (prefsStore) own(prefsStore.subscribe(wake));
    if (!studio && typeof doc.addEventListener == "function") {
      const onVis = wake;
      doc.addEventListener("visibilitychange", onVis);
      own(() => doc.removeEventListener("visibilitychange", onVis));
    }
    // Media Registry 的签名是 subscribe(query, callback)：只传回调会被判为无效并返回空取消函数，监听根本不会建立
    const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
    try {
      if (!studio && typeof media?.subscribe == "function")
        own(media.subscribe(REDUCED_QUERY, wake));
      else if (!studio && typeof E.matchMedia == "function") {
        const mq = E.matchMedia(REDUCED_QUERY);
        if (typeof mq?.addEventListener == "function") {
          mq.addEventListener("change", wake);
          own(() => mq.removeEventListener("change", wake));
        } else if (typeof mq?.addListener == "function") {
          mq.addListener(wake);
          own(() => mq.removeListener(wake));
        }
      }
    } catch {}
    function cleanup() {
      if (disposed) return;
      disposed = true;
      stopLoop();
      for (const el of items.keys()) unmount(el);
    }
    own(cleanup);
    if (!disposed && !disabled)
      for (const el of doc.querySelectorAll(SEL)) sync(el);
    return () => {
      if (scope) scope.dispose();
      else
        for (const fn of cleanups.splice(0).reverse())
          try {
            fn();
          } catch {}
    };
  };
}
