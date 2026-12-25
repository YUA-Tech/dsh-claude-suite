/**
 * Arc-style hover peek for the collapsed sidebar rail.
 *
 * Hovering the collapsed rail for an intentional dwell opens the floating
 * recent-sessions popover without altering grid tracks or reflowing the active
 * conversation. Moving the pointer onto the popover keeps it open; leaving
 * both closes it after a short grace delay.
 *
 * @param {{
 *   nav: HTMLElement | null,
 *   env: Window,
 *   active: boolean,
 *   isOpen: () => boolean,
 *   onOpen: () => void,
 *   onClose: () => void,
 *   getPopover: () => HTMLElement | null,
 *   openDelayMs?: number,
 *   closeDelayMs?: number,
 * }} options
 * @returns {() => void}
 */
export function bindRailHoverPeek({
  nav,
  env,
  clock = env,
  active,
  isOpen,
  onOpen,
  onClose,
  getPopover,
  openDelayMs = 220,
  closeDelayMs = 220,
}) {
  if (!active || !nav || typeof nav.addEventListener !== "function") {
    return () => {};
  }
  const setTimer = env?.setTimeout?.bind(env) ?? setTimeout;
  const clearTimer = env?.clearTimeout?.bind(env) ?? clearTimeout;
  let openTimer = 0;
  let closeTimer = 0;
  let attachFrame = 0;
  let hoverOwned = false;
  let popoverEl = null;

  const isEnabled = () =>
    env?.document?.documentElement?.getAttribute?.("data-claude-rail-hover-peek") !==
    "false";

  const cancelTimers = () => {
    if (openTimer) {
      clearTimer(openTimer);
      openTimer = 0;
    }
    if (closeTimer) {
      clearTimer(closeTimer);
      closeTimer = 0;
    }
    if (attachFrame) {
      clock?.cancelAnimationFrame?.(attachFrame);
      attachFrame = 0;
    }
  };

  const detachPopover = () => {
    if (!popoverEl) return;
    popoverEl.removeEventListener?.("pointerenter", onPopoverEnter);
    popoverEl.removeEventListener?.("pointerleave", onPopoverLeave);
    popoverEl = null;
  };

  const attachPopover = () => {
    const next = getPopover?.() || null;
    if (next === popoverEl) return;
    detachPopover();
    if (next && typeof next.addEventListener === "function") {
      popoverEl = next;
      popoverEl.addEventListener("pointerenter", onPopoverEnter);
      popoverEl.addEventListener("pointerleave", onPopoverLeave);
    }
  };

  const scheduleClose = () => {
    if (!hoverOwned) return;
    if (closeTimer) clearTimer(closeTimer);
    closeTimer = setTimer(() => {
      closeTimer = 0;
      if (!hoverOwned) return;
      hoverOwned = false;
      detachPopover();
      onClose();
    }, closeDelayMs);
  };

  function onPopoverEnter() {
    if (closeTimer) {
      clearTimer(closeTimer);
      closeTimer = 0;
    }
  }

  function onPopoverLeave(e) {
    if (e?.relatedTarget && nav.contains?.(e.relatedTarget)) return;
    scheduleClose();
  }

  const onRailEnter = (e) => {
    if (e?.pointerType === "touch" || !isEnabled()) return;
    if (closeTimer) {
      clearTimer(closeTimer);
      closeTimer = 0;
    }
    if (isOpen()) {
      attachPopover();
      return;
    }
    if (openTimer) clearTimer(openTimer);
    openTimer = setTimer(() => {
      openTimer = 0;
      if (!isEnabled() || isOpen()) return;
      hoverOwned = true;
      onOpen();
      attachPopover();
      if (!popoverEl && typeof clock?.requestAnimationFrame === "function") {
        attachFrame = clock.requestAnimationFrame(() => {
          attachFrame = 0;
          if (hoverOwned) attachPopover();
        });
      }
    }, openDelayMs);
  };

  const onRailLeave = (e) => {
    if (openTimer) {
      clearTimer(openTimer);
      openTimer = 0;
    }
    attachPopover();
    if (e?.relatedTarget && popoverEl?.contains?.(e.relatedTarget)) return;
    scheduleClose();
  };

  const onRailDown = () => {
    cancelTimers();
    hoverOwned = false;
    detachPopover();
  };

  const onWindowDismiss = () => {
    cancelTimers();
    if (!hoverOwned) return;
    hoverOwned = false;
    detachPopover();
    onClose();
  };

  const doc = env?.document;
  nav.addEventListener("pointerenter", onRailEnter);
  nav.addEventListener("pointerleave", onRailLeave);
  nav.addEventListener("pointerdown", onRailDown, true);
  env?.addEventListener?.("blur", onWindowDismiss);
  doc?.addEventListener?.("visibilitychange", onWindowDismiss);

  return () => {
    cancelTimers();
    hoverOwned = false;
    detachPopover();
    nav.removeEventListener("pointerenter", onRailEnter);
    nav.removeEventListener("pointerleave", onRailLeave);
    nav.removeEventListener("pointerdown", onRailDown, true);
    env?.removeEventListener?.("blur", onWindowDismiss);
    doc?.removeEventListener?.("visibilitychange", onWindowDismiss);
  };
}
