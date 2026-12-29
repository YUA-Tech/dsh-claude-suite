// The native translate transition owns position, including reversal and motion policy.
// Stretch the paint layer only. A new gesture picks up the current shape.
const pulses = new WeakMap();
const activeDrags = new WeakMap();
const clickSuppressors = new WeakMap();
const CAP_PROPS = ["--cap-x", "--cap-y", "--cap-w", "--cap-h"];
const CAP_ITEM = ".csp-tab, .csp-pill";
const SWITCH_SEL = 'button[role="switch"][aria-checked]:is(.csp-switch,[class*="_switch"])';
const USAGE_TABS_SEL = ".csb-usage-tabs";

export function springCapsule(event) {
  const node = event.currentTarget;
  const pseudo = event.pseudoElement;
  if (event.target !== node || event.propertyName !== "translate" ||
      (pseudo ? pseudo !== "::before" : !node.classList.contains("csb-usage-thumb"))) return;
  const previous = pulses.get(node);
  const style = node.ownerDocument.defaultView.getComputedStyle(node, pseudo || null);
  const start = previous?.playState === "running" ? style.scale : "1";
  previous?.cancel();
  if (event.type !== "transitionrun" || !node.animate) return;
  // Chromium shortens reversals. Keep the pulse in phase with that shorter trip.
  const move = node.getAnimations?.().find(animation =>
    animation.transitionProperty === "translate" &&
    (animation.effect?.pseudoElement || "") === pseudo);
  const duration = move?.effect.getTiming().duration ?? parseFloat(style.transitionDuration) * 1000;
  if (!(duration > 0)) return;
  const amount = (pseudo ? .085 : .115) * Math.min(1, duration / 300);
  const frames = [[0,start],[.26,(1+amount)+" .94"],[.62,".956 1.05"],
    [.82,"1.016 .989"],[1,"1"]].map(([offset,scale])=>({
      offset,scale,easing:"cubic-bezier(.36,0,.28,1)"
    }));
  try {
    const pulse = node.animate(frames, {
      duration, ...(pseudo ? {pseudoElement:pseudo} : {})
    });
    pulses.set(node,pulse);
    pulse.onfinish = () => { if (pulses.get(node) === pulse) pulses.delete(node); };
  } catch { /* Native sliding remains available without pseudo-element animation. */ }
}

function setCapsuleGeometry(track, left, top, width, height) {
  [left, top, width, height].forEach((val, idx) =>
    track.style.setProperty(CAP_PROPS[idx], val.toFixed(2).replace(/\.00$/, "") + "px"),
  );
}

function rubberBand(value, minVal, maxVal, limit = 10) {
  return value < minVal
    ? minVal - Math.min(limit, (minVal - value) * 0.22)
    : value > maxVal
      ? maxVal + Math.min(limit, (value - maxVal) * 0.22)
      : value;
}

function pickCapsuleTarget(boxes, centerX, centerY) {
  let best = boxes[0];
  let bestDist = Infinity;
  for (const box of boxes) {
    if (centerX >= box.left && centerX <= box.right && centerY >= box.top && centerY <= box.bottom) {
      return box;
    }
    const deltaX = centerX - box.cx;
    const deltaY = (centerY - box.cy) * 2;
    const dist = deltaX * deltaX + deltaY * deltaY;
    if (dist < bestDist) {
      bestDist = dist;
      best = box;
    }
  }
  return best;
}

function attachCapsuleDrag(track, clock) {
  const win = track.ownerDocument?.defaultView;
  if (typeof track.getBoundingClientRect !== "function" || !win?.addEventListener) return null;
  let committing = false;

  const clearSuppress = () => {
    const existing = clickSuppressors.get(track);
    if (!existing) return;
    if (existing.timer) win.clearTimeout?.(existing.timer);
    track.removeEventListener("click", existing.handler, true);
    clickSuppressors.delete(track);
  };
  const suppressNextClick = () => {
    clearSuppress();
    const handler = (clickEvent) => {
      if (committing) return;
      clickEvent.preventDefault();
      clickEvent.stopPropagation();
      clearSuppress();
    };
    track.addEventListener("click", handler, true);
    clickSuppressors.set(track, { handler, timer: win.setTimeout ? win.setTimeout(clearSuppress, 50) : 0 });
  };

  const onPointerDown = (downEvent) => {
    if (downEvent.button !== 0 || downEvent.isPrimary === false || activeDrags.has(track)) return;
    const pressed = downEvent.target?.closest?.(CAP_ITEM);
    const active = track.querySelector(".is-on");
    if (!pressed || pressed.parentElement !== track || pressed.disabled || !active || active.disabled) return;
    const boxes = [];
    let origin = null;
    Array.prototype.forEach.call(track.children, (child, index) => {
      const width = child?.offsetWidth, height = child?.offsetHeight;
      if (!width || !height || !child.matches?.(CAP_ITEM) || child.disabled) return;
      const left = child.offsetLeft, top = child.offsetTop;
      const box = { el: child, index, left, top, width, height, right: left + width, bottom: top + height, cx: left + width / 2, cy: top + height / 2 };
      if (child === active) origin = box;
      boxes.push(box);
    });
    if (!origin || boxes.length < 2) return;

    const trackRect = track.getBoundingClientRect();
    const scaleX = track.offsetWidth > 0 && trackRect.width > 0 ? trackRect.width / track.offsetWidth : 1;
    const scaleY = track.offsetHeight > 0 && trackRect.height > 0 ? trackRect.height / track.offsetHeight : 1;
    const fromActive = pressed === active;
    const grabX = fromActive ? Math.max(0, Math.min(origin.width, (downEvent.clientX - trackRect.left) / scaleX - origin.left)) : origin.width / 2;
    const grabY = fromActive ? Math.max(0, Math.min(origin.height, (downEvent.clientY - trackRect.top) / scaleY - origin.top)) : origin.height / 2;
    const minLeft = Math.min(...boxes.map((box) => box.left));
    const maxRight = Math.max(...boxes.map((box) => box.right));
    const minTop = Math.min(...boxes.map((box) => box.top));
    const maxBottom = Math.max(...boxes.map((box) => box.bottom));
    const multiRow = maxBottom - minTop > origin.height * 1.4;
    const drag = { pointerId: downEvent.pointerId, startX: downEvent.clientX, startY: downEvent.clientY, active: false, origin, target: origin, curWidth: origin.width, curHeight: origin.height };

    const toggleWin = (method) => {
      win[method]("pointermove", onPointerMove);
      win[method]("pointerup", onPointerUp);
      win[method]("pointercancel", onPointerCancel);
      win[method]("blur", onPointerCancel);
      win[method]("keydown", onKeyDown, true);
      track[method]("lostpointercapture", onPointerCancel);
    };

    const finish = (commit) => {
      if (activeDrags.get(track) !== drag) return;
      if (drag.frame) clock.cancelAnimationFrame(drag.frame);
      activeDrags.delete(track);
      toggleWin("removeEventListener");
      if (!drag.active) return;
      try { if (track.hasPointerCapture?.(drag.pointerId)) track.releasePointerCapture(drag.pointerId); } catch {}
      drag.target?.el.removeAttribute?.("data-cap-target");
      track.removeAttribute("data-cap-drag");
      suppressNextClick();
      const landing = commit && drag.target ? drag.target : drag.origin;
      track.toggleAttribute("data-glide", true);
      setCapsuleGeometry(track, landing.left, landing.top, landing.width, landing.height);
      track.dataset.capsule = String(landing.index);
      if (commit && landing.el !== drag.origin.el) {
        committing = true;
        try { landing.el.click?.(); } finally { committing = false; }
        try { landing.el.focus?.({ preventScroll: true }); } catch {}
      }
    };

    const onPointerMove = (moveEvent) => {
      if (moveEvent.pointerId !== drag.pointerId) return;
      const moveX = moveEvent.clientX - drag.startX;
      const moveY = moveEvent.clientY - drag.startY;
      if (!drag.active) {
        if (Math.hypot(moveX, moveY) < (fromActive ? 4 : 6)) return;
        if (!fromActive && !multiRow && Math.abs(moveY) > Math.abs(moveX) * 1.15) return finish(false);
        drag.active = true;
        track.setAttribute("data-cap-drag", "1");
        track.toggleAttribute("data-glide", false);
        drag.origin.el.setAttribute?.("data-cap-target", "1");
        try { track.setPointerCapture?.(drag.pointerId); } catch {}
      }
      moveEvent.preventDefault?.();
      const rawX = (moveEvent.clientX - trackRect.left) / scaleX - grabX;
      const rawY = multiRow ? (moveEvent.clientY - trackRect.top) / scaleY - grabY : origin.top;
      const hit = pickCapsuleTarget(boxes, rawX + drag.curWidth / 2, rawY + drag.curHeight / 2);
      if (drag.target !== hit) {
        drag.target?.el.removeAttribute?.("data-cap-target");
        drag.target = hit;
        hit.el.setAttribute?.("data-cap-target", "1");
      }
      drag.curWidth = hit.width;
      drag.curHeight = hit.height;
      drag.x = rawX;
      drag.y = rawY;
      if (!drag.frame && !(drag.frame = clock?.requestAnimationFrame(paint))) paint();
    };
    const paint = () => {
      drag.frame = 0;
      if (track.isConnected === false) return finish(false);
      const {target:hit, x:rawX, y:rawY} = drag;
      setCapsuleGeometry(
        track,
        rubberBand(rawX, minLeft, Math.max(minLeft, maxRight - hit.width)),
        multiRow ? rubberBand(rawY, minTop, Math.max(minTop, maxBottom - hit.height)) : hit.top,
        hit.width,
        hit.height,
      );
    };
    const onPointerUp = (upEvent) => upEvent.pointerId === drag.pointerId && finish(true);
    const onPointerCancel = (cancelEvent) => (cancelEvent?.pointerId == null || cancelEvent.pointerId === drag.pointerId) && finish(false);
    const onKeyDown = (keyEvent) => {
      if (keyEvent.key !== "Escape" || !drag.active) return;
      keyEvent.preventDefault?.();
      keyEvent.stopPropagation?.();
      finish(false);
    };

    drag.cancel = () => finish(false);
    activeDrags.set(track, drag);
    toggleWin("addEventListener");
  };

  track.addEventListener("pointerdown", onPointerDown);
  return () => {
    track.removeEventListener("pointerdown", onPointerDown);
    // Callback refs also detach when React re-renders the same node.
    const cleanup = () => {
      if (track.isConnected) return;
      activeDrags.get(track)?.cancel();
      clearSuppress();
    };
    if (track.isConnected) queueMicrotask(cleanup);
    else cleanup();
  };
}

// React detaches the previous ref before committing the next selection.
// Leave geometry on the track so interrupted CSS transitions retarget in place.
export function capsuleRef(clock) {
  let observer, bound, unbindDrag;
  return track => {
    observer?.disconnect();
    bound?.removeEventListener("transitionrun", springCapsule);
    unbindDrag?.();
    unbindDrag = null;
    if (!track) return;
    bound = track;
    track.addEventListener("transitionrun", springCapsule);
    unbindDrag = attachCapsuleDrag(track, clock);
    const selected = track.querySelector(".is-on");
    const Resize = track.ownerDocument.defaultView?.ResizeObserver;
    if (!selected || !Resize) {
      delete track.dataset.capsule;
      return;
    }
    const index = String(Array.prototype.indexOf.call(track.children, selected));
    function align() {
      if (track.hasAttribute?.("data-cap-drag")) return;
      const width = selected.offsetWidth, height = selected.offsetHeight;
      if (!width || !height) {
        delete track.dataset.capsule;
        return;
      }
      const geometry = [selected.offsetLeft, selected.offsetTop, width, height];
      const changed = geometry.some((value, idx) => track.style.getPropertyValue(CAP_PROPS[idx]) !== value + "px");
      if (!changed && track.dataset.capsule === index) return;
      track.toggleAttribute("data-glide", track.dataset.capsule != null && track.dataset.capsule !== index);
      setCapsuleGeometry(track, geometry[0], geometry[1], geometry[2], geometry[3]);
      track.dataset.capsule = index;
    }
    align();
    observer = new Resize(align);
    observer.observe(track);
    observer.observe(selected);
  };
}

// Delegated desktop drag-to-toggle for all switches + drag-to-select for heatmap capsule tabs.
export function installSwitchDrag(services) {
  const win = services?.env || globalThis;
  const doc = win?.document;
  const {frames, style} = services?.cse ?? {};
  const clock = frames?.switches;
  if (!doc?.addEventListener || !win?.addEventListener) return () => {};

  let active = null;
  let committing = false;
  let suppressEntry = null;
  // A pointer can remain held for much longer than a click debounce after
  // Escape. Keep only a weak reference until release or the next gesture.
  let cancelled;
  const blockCancelled = event => {
    if (!cancelled || !event.detail) return;
    const el = event.target?.closest?.(SWITCH_SEL);
    if (!cancelled.delete(el)) return;
    event.preventDefault();
    event.stopImmediatePropagation();
  };

  const clearSuppress = () => {
    if (!suppressEntry) return;
    if (suppressEntry.timer) win.clearTimeout?.(suppressEntry.timer);
    suppressEntry.el.removeEventListener("click", suppressEntry.handler, true);
    suppressEntry = null;
  };
  const suppressNextClick = (targetEl) => {
    clearSuppress();
    const handler = (clickEvent) => {
      if (committing || clickEvent.detail === 0) return;
      clickEvent.preventDefault();
      clickEvent.stopPropagation();
      clearSuppress();
    };
    targetEl.addEventListener("click", handler, true);
    suppressEntry = {
      el: targetEl,
      handler,
      timer: win.setTimeout ? win.setTimeout(clearSuppress, 50) : 0,
    };
  };

  const startUsageTabsDrag = (downEvent, tabsEl) => {
    const buttons = Array.from(tabsEl.querySelectorAll?.('button[role="tab"]') || []);
    if (buttons.length < 2) return;
    const pressedBtn = downEvent.target?.closest?.('button[role="tab"]');
    if (!pressedBtn || !buttons.includes(pressedBtn) || pressedBtn.disabled) return;
    const originIdx = Math.max(
      0,
      buttons.findIndex((btn) => btn.getAttribute("aria-selected") === "true" || btn.classList?.contains?.("is-on")),
    );
    const rect = typeof tabsEl.getBoundingClientRect === "function" ? tabsEl.getBoundingClientRect() : null;
    if (!rect || !(rect.width > 0)) return;
    const inset = 2.5;
    const innerWidth = Math.max(1, rect.width - inset * 2);
    const slotWidth = innerWidth / buttons.length;
    const rtl = win.getComputedStyle?.(tabsEl)?.direction === "rtl";
    const fromSelected = buttons[originIdx] === pressedBtn;
    const pointerLocal = rtl ? rect.right - downEvent.clientX - inset : downEvent.clientX - rect.left - inset;
    const grabOffset = fromSelected
      ? Math.max(0, Math.min(slotWidth, pointerLocal - originIdx * slotWidth))
      : slotWidth / 2;
    const drag = {
      el: tabsEl,
      pointerId: downEvent.pointerId,
      startX: downEvent.clientX,
      startY: downEvent.clientY,
      originIdx,
      targetIdx: originIdx,
      moved: false,
    };

    const toggleListeners = (method) => {
      win[method]("pointermove", onPointerMove);
      win[method]("pointerup", onPointerUp);
      win[method]("pointercancel", onPointerCancel);
      win[method]("blur", onPointerCancel);
      win[method]("keydown", onKeyDown, true);
      tabsEl[method]("lostpointercapture", onPointerCancel);
    };

    const finish = (commit) => {
      if (active !== drag) return;
      active = null;
      toggleListeners("removeEventListener");
      try { if (tabsEl.hasPointerCapture?.(drag.pointerId)) tabsEl.releasePointerCapture(drag.pointerId); } catch {}
      buttons.forEach((btn) => btn.removeAttribute?.("data-cap-target"));
      tabsEl.removeAttribute("data-cap-drag");
      if (!drag.moved) return;
      suppressNextClick(tabsEl);
      const landingIdx = commit ? drag.targetIdx : drag.originIdx;
      tabsEl.style.setProperty("--usage-tab-index", String(landingIdx));
      if (commit && landingIdx !== drag.originIdx) {
        committing = true;
        try { buttons[landingIdx]?.click?.(); } finally { committing = false; }
        try { buttons[landingIdx]?.focus?.({ preventScroll: true }); } catch {}
      }
    };

    const onPointerMove = (moveEvent) => {
      if (moveEvent.pointerId !== drag.pointerId) return;
      const moveX = moveEvent.clientX - drag.startX;
      const moveY = moveEvent.clientY - drag.startY;
      if (!drag.moved) {
        if (Math.hypot(moveX, moveY) < (fromSelected ? 3.5 : 5.5)) return;
        if (Math.abs(moveY) > Math.abs(moveX) * 1.25 && Math.abs(moveY) > 6) return finish(false);
        drag.moved = true;
        tabsEl.setAttribute("data-cap-drag", "1");
        buttons[drag.originIdx]?.setAttribute?.("data-cap-target", "1");
        try { tabsEl.setPointerCapture?.(drag.pointerId); } catch {}
      }
      moveEvent.preventDefault?.();
      const localX = rtl ? rect.right - moveEvent.clientX - inset : moveEvent.clientX - rect.left - inset;
      const rawIndex = (localX - grabOffset) / slotWidth;
      const maxIndex = buttons.length - 1;
      const clampedIndex = rawIndex < 0
        ? -Math.min(0.12, -rawIndex * 0.22)
        : rawIndex > maxIndex
          ? maxIndex + Math.min(0.12, (rawIndex - maxIndex) * 0.22)
          : rawIndex;
      const nextTarget = Math.max(0, Math.min(maxIndex, Math.round(rawIndex)));
      if (nextTarget !== drag.targetIdx) {
        buttons[drag.targetIdx]?.removeAttribute?.("data-cap-target");
        drag.targetIdx = nextTarget;
        buttons[nextTarget]?.setAttribute?.("data-cap-target", "1");
      }
      tabsEl.style.setProperty("--usage-tab-index", clampedIndex.toFixed(3));
    };
    const onPointerUp = (upEvent) => upEvent.pointerId === drag.pointerId && finish(true);
    const onPointerCancel = (cancelEvent) =>
      (cancelEvent?.pointerId == null || cancelEvent.pointerId === drag.pointerId) && finish(false);
    const onKeyDown = (keyEvent) => {
      if (keyEvent.key !== "Escape") return;
      keyEvent.preventDefault?.();
      keyEvent.stopPropagation?.();
      finish(false);
    };

    drag.cancel = () => finish(false);
    active = drag;
    toggleListeners("addEventListener");
  };

  const onPointerDown = (downEvent) => {
    if (downEvent.button !== 0 || downEvent.isPrimary === false || active) return;
    if (cancelled) cancelled = null;
    clearSuppress();
    const usageTabs = downEvent.target?.closest?.(USAGE_TABS_SEL);
    if (usageTabs) return startUsageTabsDrag(downEvent, usageTabs);
    const switchEl = downEvent.target?.closest?.(SWITCH_SEL);
    if (!switchEl || switchEl.disabled || switchEl.getAttribute("aria-disabled") === "true") return;
    const initialOn = switchEl.getAttribute("aria-checked") === "true";
    // CSS uses a 16px path in both switch sizes. Measure the rendered scale
    // once, never the thumb (its press transform may already be active).
    const width = switchEl.offsetWidth;
    const scale = width && switchEl.getBoundingClientRect().width / width || 1;
    const travel = 16;
    const drag = {
      el: switchEl,
      pointerId: downEvent.pointerId,
      startX: downEvent.clientX,
      startY: downEvent.clientY,
      initialOn,
      preview: initialOn,
      travel,
      rtl: win.getComputedStyle?.(switchEl)?.direction === "rtl",
      moved: false,
    };
    // Resolve intent on every input, but only paint the latest preview per frame.
    const paint = () => {
      drag.frame = 0;
      if (active !== drag) return;
      const x = Number(drag.x.toFixed(2)) + "px";
      const progress = drag.progress.toFixed(3);
      if (style) {
        style.property(switchEl, "--sw-x", x);
        style.property(switchEl, "--sw-p", progress);
        style.attribute(switchEl, "data-sw-preview", drag.preview);
      } else {
        switchEl.style.setProperty("--sw-x", x);
        switchEl.style.setProperty("--sw-p", progress);
        switchEl.setAttribute("data-sw-preview", String(drag.preview));
      }
    };
    switchEl.setAttribute("data-sw-press", "1");

    const toggleListeners = (method) => {
      win[method]("pointermove", onPointerMove);
      win[method]("pointerup", onPointerUp);
      win[method]("pointercancel", onPointerCancel);
      win[method]("blur", onPointerCancel);
      win[method]("keydown", onKeyDown, true);
      switchEl[method]("lostpointercapture", onPointerCancel);
    };

    const finish = (commit) => {
      if (active !== drag) return;
      active = null;
      toggleListeners("removeEventListener");
      try { if (switchEl.hasPointerCapture?.(drag.pointerId)) switchEl.releasePointerCapture(drag.pointerId); } catch {}
      if (drag.frame) clock.cancelAnimationFrame(drag.frame);
      switchEl.removeAttribute("data-sw-press");
      switchEl.removeAttribute("data-sw-drag");
      switchEl.removeAttribute("data-sw-preview");
      switchEl.style.removeProperty("--sw-x");
      switchEl.style.removeProperty("--sw-p");
      if (!commit) {
        cancelled = new WeakSet([switchEl]);
        return;
      }
      if (!drag.moved) return;
      suppressNextClick(switchEl);
      if (!switchEl.disabled && switchEl.isConnected !== false &&
          switchEl.getAttribute("aria-disabled") !== "true" &&
          drag.preview !== (switchEl.getAttribute("aria-checked") === "true")) {
        committing = true;
        try { switchEl.click?.(); } finally { committing = false; }
      }
    };

    const onPointerMove = (moveEvent) => {
      if (moveEvent.pointerId !== drag.pointerId) return;
      const rawDelta = (moveEvent.clientX - drag.startX) * (drag.rtl ? -1 : 1) / scale;
      const deltaY = (moveEvent.clientY - drag.startY) / scale;
      if (!drag.moved) {
        if (Math.abs(deltaY) > Math.abs(rawDelta) * 1.4 && Math.abs(deltaY) > 6) return finish(false);
        if (Math.abs(rawDelta) < 3) return;
        drag.moved = true;
        switchEl.setAttribute("data-sw-drag", "1");
        try { switchEl.setPointerCapture?.(drag.pointerId); } catch {}
      }
      moveEvent.preventDefault?.();
      const basePos = drag.initialOn ? drag.travel : 0;
      const rawPos = basePos + rawDelta;
      const clampedX = rubberBand(rawPos, 0, drag.travel, 1);
      const progress = Math.max(0, Math.min(1, rawPos / drag.travel));
      // A narrow dead band prevents chatter when the pointer rests at centre.
      drag.preview = progress >= (drag.preview ? .45 : .55);
      drag.x = clampedX;
      drag.progress = progress;
      if (!drag.frame && !(drag.frame = clock?.requestAnimationFrame(paint))) paint();
    };
    const onPointerUp = (upEvent) => {
      if (upEvent.pointerId !== drag.pointerId) return;
      if (drag.moved && Number.isFinite(upEvent.clientX)) onPointerMove(upEvent);
      finish(true);
    };
    const onPointerCancel = (cancelEvent) =>
      (cancelEvent?.pointerId == null || cancelEvent.pointerId === drag.pointerId) && finish(false);
    const onKeyDown = (keyEvent) => {
      if (keyEvent.key !== "Escape") return;
      keyEvent.preventDefault?.();
      keyEvent.stopPropagation?.();
      finish(false);
    };

    drag.cancel = () => finish(false);
    active = drag;
    toggleListeners("addEventListener");
  };

  const hide = () => { if (doc.hidden) active?.cancel() };
  doc.addEventListener("visibilitychange", hide);
  doc.addEventListener("click", blockCancelled, true);
  doc.addEventListener("pointerdown", onPointerDown);
  return () => {
    doc.removeEventListener("visibilitychange", hide);
    doc.removeEventListener("click", blockCancelled, true);
    doc.removeEventListener("pointerdown", onPointerDown);
    active?.cancel();
    clearSuppress();
  };
}
