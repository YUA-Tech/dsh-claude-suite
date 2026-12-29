import { resolveHostThemeGlyphs, themeShapeAt } from "../engine/themeShape.js";
import { createMorphTween } from "../engine/tween.js";
export default function initThemeToggle(studio, commonModule, cseModule, selectorsModule) {
  const { MUTATION_CHILD } = cseModule,
    { REDUCE_MOTION_QUERY, isZhLocale } = commonModule,
    { createSvgEl, liveUiElement } = selectorsModule,
    headerSelector = 'header, [class*="_titleRow"], [data-conversation-header-corner], [data-global-panel]';
  function installThemeToggle(
    host,
    React,
    { env, cse, domBus, media, cssCompute = null, spatial = null, ReactDOM, ReactDOMClient, DshPrimitives },
  ) {
    const doc = env.document;
    if (typeof env.MutationObserver != "function" || !doc?.body) return;
    const RIPPLE_START = 12;
    const RIPPLE_STEPS = 24;
    const rippleFrames = (radius, feather) => Array.from({ length: RIPPLE_STEPS + 1 }, (_, i) => {
      const offset = (i / RIPPLE_STEPS) ** 1.4;
      // A short acceleration at the button, an even sweep, and a soft landing.
      const progress = .28 * offset + .72 * offset ** 2 * (3 - 2 * offset);
      const band = feather ? 6 + (feather - 6) * Math.min(1, progress * 4) : 0;
      return {
        offset,
        r: Math.round(RIPPLE_START + (radius - RIPPLE_START) * progress + band),
        band: Math.round(band),
      };
    });
    const softRipple = (() => {
        try {
          const css = env.CSS ?? globalThis.CSS;
          if (typeof css?.registerProperty != "function") return false;
          if (
            typeof css.supports == "function" &&
            !css.supports("mask-image", "radial-gradient(circle at 0px 0px, #000 0px, transparent 1px)")
          )
            return false;
          for (const [name, initialValue] of [
            ["--cs-ripple-r", "0px"],
            ["--cs-ripple-f", "0px"],
          ]) {
            try {
              css.registerProperty({
                name,
                syntax: "<length>",
                inherits: true,
                initialValue,
              });
            } catch {}
          }
          return true;
        } catch {
          return false;
        }
      })();
    const scope = cse.resources.scope(),
      createElement = React.createElement,
      Button = DshPrimitives?.Button,
      Tooltip = DshPrimitives?.Tooltip,
      ThemeGlyph = (React.memo || ((fn) => fn))(
        ({ scheme: colorScheme }) => {
          const glyphs = React.useRef(resolveHostThemeGlyphs(doc)).current,
            initialPhase = React.useRef(colorScheme === "dark" ? 1 : 0).current,
            initialStyle = React.useRef({ "--cs-theme-phase": initialPhase }).current;
          return createElement(
            "svg",
            {
              className: "csb-theme-morph",
              "data-scheme": colorScheme,
              "data-cs-host-glyph": glyphs.fromHost ? "1" : "0",
              width: 18,
              height: 18,
              style: initialStyle,
              viewBox: glyphs.viewBox,
              fill: "none",
              stroke: "currentColor",
              strokeWidth: glyphs.strokeWidth,
              strokeLinecap: "round",
              strokeLinejoin: "round",
              shapeRendering: "geometricPrecision",
              "aria-hidden": true,
              focusable: "false",
            },
            createElement(
              "g",
              {
                className: "csb-theme-sun",
              },
              createElement("path", {
                className: "csb-theme-body",
                d: glyphs.shapeAt(initialPhase),
                "data-cs-shape-t": String(initialPhase),
                vectorEffect: "non-scaling-stroke",
              }),
              createElement(
                "g",
                {
                  className: "csb-theme-rays",
                },
                glyphs.rays.map((ze, at) =>
                  createElement("path", {
                    key: at,
                    d: ze,
                    vectorEffect: "non-scaling-stroke",
                  }),
                ),
              ),
            ),
          );
        },
        // After mount, morphBody() imperatively owns SVG geometry & --cs-theme-phase.
        // Never let React re-render overwrite the live morph pose during ViewTransition.
        () => true,
      ),
      readScheme = () => {
        try {
          const theme = host.theme?.getTheme?.();
          if (theme?.active?.colorScheme === "dark" || theme?.active?.colorScheme === "light")
            return theme.active.colorScheme;
        } catch {}
        return doc.body?.hasAttribute("data-ds-dark-theme") ||
          doc.documentElement.getAttribute("data-theme") === "dark"
          ? "dark"
          : "light";
      },
      motionScale = () => {
        if (cssCompute) return cssCompute.motionScale();
        try {
          if (media.matches(REDUCE_MOTION_QUERY)) return 0;
          const readStyle = env.getComputedStyle || globalThis.getComputedStyle,
            value = Number(readStyle(doc.documentElement).getPropertyValue("--motion").trim() || "1");
          return Number.isFinite(value) ? Math.max(0, Math.min(2, value)) : 1;
        } catch {
          return 1;
        }
      },
      isChinese = () => isZhLocale(env),
      themeLabel = (dark) =>
        isChinese()
          ? dark
            ? "切换为浅色模式"
            : "切换为深色模式"
          : dark
            ? "Switch to light mode"
            : "Switch to dark mode",
      subscribers = new Set();
    let scheme = readScheme(),
      activeTransition = null,
      rippleOrigin = null,
      requestId = 0,
      pendingScheme = null,
      wave = null,
      capturedPress = null;
    // The body is a single outline, so a scheme change is a geometry change: the disc
    // turns into the crescent by moving its own vertices. Rays fade; the body never
    // cross-fades. The tween is the suite's shared one, so a second switch cancels
    // the first instead of running beside it, and the shape on screen is where the
    // next one starts.
    const morphTween = createMorphTween({ env, cse, motionScale, duration: 525 });
    scope.own(() => morphTween.dispose());
    let prewarmHandle = null;
    const clearPrewarm = () => {
      if (prewarmHandle) {
        prewarmHandle();
        prewarmHandle = null;
      }
      if (env.__CLAUDE_SUITE_THEME_PREWARM__ === runPrewarmNow) {
        delete env.__CLAUDE_SUITE_THEME_PREWARM__;
      }
    };
    const themeGlyphOptions = (svgNode, glyphs) => {
      const hostActive = svgNode?.getAttribute?.("data-cs-host-glyph") === "1";
      return {
        sunPath: hostActive ? glyphs.sunBodyD : glyphs.sunBodyD || themeShapeAt(0),
        moonPath: hostActive ? glyphs.moonBodyD : glyphs.moonBodyD || themeShapeAt(1),
        rays: glyphs.rays,
        viewBox: hostActive ? glyphs.viewBox : "0 0 16 16",
      };
    };
    const runPrewarmNow = () => {
      prewarmHandle = null;
      const themeMorph = env.__CLAUDE_SUITE_THEME_MORPH__;
      if (typeof themeMorph?.prewarmSvg !== "function") return;
      const glyphs = resolveHostThemeGlyphs(doc);
      const svgNodes = doc.querySelectorAll?.("svg.csb-theme-morph") || [];
      for (const svgNode of svgNodes) {
        themeMorph.prewarmSvg(svgNode, themeGlyphOptions(svgNode, glyphs));
      }
    };
    scope.own(clearPrewarm);
    const scheduleThemePrewarm = () => {
      env.__CLAUDE_SUITE_THEME_PREWARM__ = runPrewarmNow;
      if (prewarmHandle) return;
      if (typeof env.requestIdleCallback === "function") {
        const idleId = env.requestIdleCallback(runPrewarmNow, { timeout: 600 });
        prewarmHandle = () => env.cancelIdleCallback?.(idleId);
      } else if (typeof env.setTimeout === "function") {
        const timerId = env.setTimeout(runPrewarmNow, 140);
        prewarmHandle = () => env.clearTimeout?.(timerId);
      }
    };
    const syncHostSvg = (svg, glyphs) => {
      if (!svg || !glyphs?.fromHost) return;
      if (svg.getAttribute?.("data-cs-host-glyph") === "1") return;
      const bodyEl = svg.querySelector?.(".csb-theme-body");
      // Wait for the last frame before adopting a late-mounted host sprite.
      const themeMorph = env.__CLAUDE_SUITE_THEME_MORPH__;
      if (bodyEl && (morphTween.current(bodyEl) !== null || themeMorph?.isRunning?.(svg))) return;
      svg.setAttribute?.("data-cs-host-glyph", "1");
      svg.setAttribute?.("viewBox", glyphs.viewBox);
      svg.setAttribute?.("stroke-width", String(glyphs.strokeWidth));
      const raysGroup = svg.querySelector?.(".csb-theme-rays");
      if (raysGroup && doc.createElementNS) {
        raysGroup.replaceChildren?.(
          ...glyphs.rays.map((dStr) => {
            const pNode = doc.createElementNS("http://www.w3.org/2000/svg", "path");
            pNode.setAttribute("d", dStr);
            pNode.setAttribute("vector-effect", "non-scaling-stroke");
            return pNode;
          }),
        );
      }
      if (bodyEl) {
        const phase = Number(bodyEl.getAttribute?.("data-cs-shape-t") || 0);
        const tNow = phase * phase * (3 - 2 * phase);
        bodyEl.setAttribute?.("d", glyphs.shapeAt(tNow));
      }
    };
    const morphBody = (target) => {
      const nodes = doc.querySelectorAll?.(".csb-theme-body");
      if (!nodes?.length) return;
      const glyphs = resolveHostThemeGlyphs(doc);
      const still = doc.visibilityState === "hidden" || studio.blocked("theme") || cse.motion?.allowDecoration?.() === false ||
        media.matches?.(REDUCE_MOTION_QUERY) || media.matches?.("(forced-colors: active)");
      const themeMorph = env.__CLAUDE_SUITE_THEME_MORPH__;
      for (const el of nodes) {
        const ownerSvg = el.ownerSVGElement || el.closest?.("svg.csb-theme-morph");
        ownerSvg?.setAttribute?.("data-scheme", target ? "dark" : "light");
        syncHostSvg(ownerSvg, glyphs);
        if (ownerSvg && typeof themeMorph?.morphSvg === "function") {
          themeMorph.morphSvg(ownerSvg, {
            targetPhase: target,
            ...themeGlyphOptions(ownerSvg, glyphs),
            reduced: still,
          });
          continue;
        }
        const hostActive = ownerSvg?.getAttribute?.("data-cs-host-glyph") === "1";
        const shapeFn = hostActive ? glyphs.shapeAt : themeShapeAt;
        const from = Number(el.getAttribute("data-cs-shape-t") || 0);
        morphTween.to(
          el,
          (t) => {
            const phase = Math.max(0, Math.min(1, t));
            const pose = phase * phase * (3 - 2 * phase);
            el.setAttribute("d", shapeFn(pose));
            el.setAttribute("data-cs-shape-t", String(t));
            ownerSvg?.style?.setProperty?.("--cs-theme-phase", String(pose));
            if (phase === target) syncHostSvg(ownerSvg, glyphs);
          },
          from,
          target,
          { reduced: still },
        );
      }
    };
    const notifySubscribers = () => {
        for (const listener of [...subscribers])
          try {
            listener();
          } catch {}
      },
      publishScheme = (nextScheme) => {
        if (nextScheme === scheme || (nextScheme !== "light" && nextScheme !== "dark")) return;
        {
          scheme = nextScheme;
          cssCompute?.invalidateExternal?.();
          if (!rippleOrigin) morphBody(nextScheme === "dark" ? 1 : 0);
          notifySubscribers();
        }
      },
      subscribe = (listener) => (subscribers.add(listener), () => subscribers.delete(listener)),
      getSnapshot = () => scheme + (isChinese() ? ":zh" : ":en");
    let unsubscribeHost = null,
      unsubscribeLocale = null;
    try {
      typeof host.on == "function" &&
        (unsubscribeHost = host.on("theme/change", (event) => {
          publishScheme(event?.active?.colorScheme || readScheme());
        }));
    } catch {}
    try {
      typeof host.locale?.subscribe == "function" &&
        (unsubscribeLocale = host.locale.subscribe(notifySubscribers));
    } catch {}
    scope.own(() => {
      typeof unsubscribeHost == "function" && unsubscribeHost();
      typeof unsubscribeLocale == "function" && unsubscribeLocale();
    });
    const themeObserver = scope.observer(env.MutationObserver, (records) => {
      let langChanged = false;
      for (const rec of records || [])
        if (rec.attributeName === "lang") langChanged = true;
      publishScheme(readScheme());
      if (langChanged) notifySubscribers();
    });
    themeObserver.observe(doc.documentElement, {
      attributes: true,
      attributeFilter: ["data-theme", "lang"],
    });
    themeObserver.observe(doc.body, {
      attributes: true,
      attributeFilter: ["data-ds-dark-theme"],
    });
    const clearRipple = () => {
        const root = doc.documentElement;
        // A filling animation outlives its pseudo-element and would apply to the
        // next transition, so it is released together with the ripple state.
        wave?.cancel?.();
        wave = null;
        root.removeAttribute("data-claude-theme-ripple");
        root.removeAttribute("data-claude-theme-soft");
        root.style?.removeProperty?.("--cs-ripple-x");
        root.style?.removeProperty?.("--cs-ripple-y");
        root.style?.removeProperty?.("--cs-ripple-f");
        root.style?.removeProperty?.("--cs-ripple-r");
        rippleOrigin?.removeAttribute("data-csb-theme-ripple-origin");
        rippleOrigin?.removeAttribute("data-csb-theme-pointer-press");
        rippleOrigin = null;
        capturedPress = null;
      },
      applyTheme = (nextScheme) => {
        try {
          if (typeof host.theme?.setTheme == "function") {
            host.theme.setTheme(nextScheme);
            publishScheme(readScheme());
            return;
          }
        } catch (error) {
          console.warn("[claude-suite] theme.setTheme failed:", error);
        }
        doc.documentElement.setAttribute("data-theme", nextScheme);
        nextScheme === "dark"
          ? doc.body?.setAttribute("data-ds-dark-theme", "")
          : doc.body?.removeAttribute("data-ds-dark-theme");
        publishScheme(nextScheme);
      },
      switchTheme = (event, cube = null) => {
        const nextScheme = cube ? null : (pendingScheme || readScheme()) === "dark" ? "light" : "dark",
          origin = cube || (event?.currentTarget?.nodeType === 1 ? event.currentTarget : null),
          scale = motionScale(),
          canAnimate = !studio.blocked("theme") &&
            scale > 0 &&
            !media.matches?.(REDUCE_MOTION_QUERY) &&
            !media.matches?.("(forced-colors: active)") &&
            doc.visibilityState !== "hidden" &&
            doc.documentElement.getAttribute("data-claude-cse-motion-policy") !== "quiet" &&
            cse.motion.allowDecoration() &&
            typeof doc.startViewTransition === "function";

        // A second activation on the same button reverses the visible wave in place.
        // Keep both snapshots until the reverse finishes, then commit the old theme.
        if (canAnimate && !cube && origin && origin === rippleOrigin &&
            wave?.playState === "running" && wave.currentTime > 0 &&
            typeof wave.updatePlaybackRate === "function") {
          pendingScheme = nextScheme;
          wave.updatePlaybackRate(nextScheme === scheme ? 1 : -1);
          morphBody(nextScheme === "dark" ? 1 : 0);
          return;
        }

        const version = ++requestId;
        pendingScheme = nextScheme;
        let committed = false;
        const commit = () => {
          if (version !== requestId || committed) return;
          committed = true;
          if (!cube) return applyTheme(nextScheme);
          if (!cube.isConnected) return;
          replaying = cube;
          try {
            cube.click();
          } finally {
            replaying = null;
          }
        };
        const previousOrigin = rippleOrigin;
        if (activeTransition) {
          try {
            activeTransition.skipTransition?.();
          } catch {}
          activeTransition = null;
          clearRipple();
        }
        if (!canAnimate) {
          commit();
          pendingScheme = null;
          if (previousOrigin) morphBody(scheme === "dark" ? 1 : 0);
          return;
        }
        const bounds = origin?.getBoundingClientRect?.();
        !cube &&
          bounds &&
          spatial &&
          spatial.recordAnchor("theme-toggle", bounds, {
            next: nextScheme,
          });
        const centerX = Math.round(bounds ? bounds.left + bounds.width / 2 : env.innerWidth - 52),
          centerY = Math.round(bounds ? bounds.top + bounds.height / 2 : 24),
          radius = Math.ceil(
            Math.hypot(
              Math.max(centerX, env.innerWidth - centerX),
              Math.max(centerY, env.innerHeight - centerY),
            ),
          ),
          viewportPixels = (env.innerWidth || 0) * (env.innerHeight || 0),
          // Above ~600k px (desktop / 1080p / 1440p / 4K), animating a 5-stop
          // radial-gradient mask-image forces per-frame CPU/paint re-rasterization
          // in Chromium. Switch to pure GPU-composited clip-path: circle() instead.
          soft =
            softRipple &&
            !cube &&
            viewportPixels <= 600000 &&
            doc.documentElement.getAttribute("data-claude-cse-motion-policy") !== "limited",
          feather = soft ? Math.round(Math.min(116, Math.max(44, radius * .05))) : 0,
          rippleDuration = Math.round(
            Math.min(1360, Math.max(studio.rippleMs, 665 + 10.2 * Math.sqrt(radius))) * scale,
          ),
          frames = rippleFrames(radius, feather),
          root = doc.documentElement;
        root.setAttribute("data-claude-theme-ripple", nextScheme || "settings");
        if (!cube) {
          if (soft) root.setAttribute("data-claude-theme-soft", "");
          root.style?.setProperty?.("--cs-ripple-x", centerX + "px");
          root.style?.setProperty?.("--cs-ripple-y", centerY + "px");
          root.style?.setProperty?.("--cs-ripple-f", frames[0].band + "px");
          root.style?.setProperty?.("--cs-ripple-r", frames[0].r + "px");
        }
        !cube && origin && ((rippleOrigin = origin), origin.setAttribute("data-csb-theme-ripple-origin", ""));
        let transition, waveStarted = false;
        try {
          transition = doc.startViewTransition(() => {
            typeof ReactDOM?.flushSync == "function" ? ReactDOM.flushSync(commit) : commit();
            if (cube) return new Promise((resolve) => env.setTimeout(resolve, 32));
          });
        } catch {
          clearRipple();
          commit();
          pendingScheme = null;
          return;
        }
        activeTransition = transition;
        transition.ready
          .then(() => {
            if (activeTransition === transition) {
              if (studio.blocked("theme") || !cse.motion.allowDecoration() ||
                  media.matches?.(REDUCE_MOTION_QUERY) || media.matches?.("(forced-colors: active)")) {
                transition.skipTransition?.();
                return;
              }
              waveStarted = true;
              if (rippleOrigin) morphBody(scheme === "dark" ? 1 : 0);
              wave = cse.motion.animate(
                doc.documentElement,
                cube
                  ? [{ opacity: 0 }, { opacity: 1 }]
                  : soft
                    ? frames.map(({ offset, r, band }) => ({
                        offset,
                        "--cs-ripple-r": r + "px",
                        "--cs-ripple-f": band + "px",
                      }))
                    : frames.map(({ offset, r }) => ({
                        offset,
                        clipPath: `circle(${r}px at ${centerX}px ${centerY}px)`,
                      })),
                {
                  duration: cube ? Math.round(410 * scale) : rippleDuration,
                  easing: cube ? "cubic-bezier(.32, .06, .22, 1)" : "linear",
                  pseudoElement: "::view-transition-new(root)",
                  // Without this the radius drops back to 0 on the last frame,
                  // hiding the new theme and flashing the old one.
                  fill: "both",
                },
                "theme",
              );
            }
          })
          .catch(() => {
            if (activeTransition === transition)
              try {
                transition.skipTransition?.();
              } catch {}
          });
        const finish = () => {
          // A superseded transition must not cancel its successor.
          if (activeTransition !== transition) return;
          if (!committed && version === requestId) commit();
          if (!cube && pendingScheme && pendingScheme !== scheme) {
            const settle = () => applyTheme(pendingScheme);
            typeof ReactDOM?.flushSync == "function" ? ReactDOM.flushSync(settle) : settle();
          }
          activeTransition = null;
          pendingScheme = null;
          const hadOrigin = rippleOrigin;
          clearRipple();
          if (hadOrigin && !waveStarted) morphBody(scheme === "dark" ? 1 : 0);
        };
        transition.finished.then(finish, finish);
      };
    // Chromium retargets pointer events to the document element during capture.
    // Recover a matching press and release over the live button for wave reversal.
    const overRippleOrigin = (event) => {
      if (event.target !== doc.documentElement || !rippleOrigin?.isConnected) return false;
      const box = rippleOrigin.getBoundingClientRect();
      return event.clientX >= box.left && event.clientX <= box.right &&
        event.clientY >= box.top && event.clientY <= box.bottom;
    };
    const resetCapturedPress = () => {
      rippleOrigin?.removeAttribute("data-csb-theme-pointer-press");
      capturedPress = null;
    };
    function ripplePointerDown(event) {
      resetCapturedPress();
      if (event.button !== 0 || !event.isPrimary || !overRippleOrigin(event)) return;
      capturedPress = { id: event.pointerId, released: false };
      rippleOrigin.setAttribute("data-csb-theme-pointer-press", "");
    }
    function ripplePointerUp(event) {
      if (capturedPress?.id !== event.pointerId) return;
      rippleOrigin?.removeAttribute("data-csb-theme-pointer-press");
      capturedPress.released = overRippleOrigin(event);
    }
    function ripplePointerClick(event) {
      const activate = capturedPress?.released && event.button === 0 &&
        event.detail > 0 && overRippleOrigin(event);
      resetCapturedPress();
      if (!activate) return;
      event.preventDefault();
      event.stopPropagation();
      switchTheme({ currentTarget: rippleOrigin });
    }
    let replaying = null;
    // Keep the host responsible for the saved choice, including follow-system.
    function settingsClick(event) {
      if (replaying || event.defaultPrevented || event.button > 0) return;
      const cube = event.target?.closest?.(
        '[data-shortcut-modal="settings"] button[class*="_themeCube"][aria-pressed="false"]',
      );
      if (
        !cube ||
        cube.disabled ||
        typeof doc.startViewTransition !== "function" ||
        studio.blocked("theme") ||
        !motionScale() ||
        !cse.motion.allowDecoration() ||
        doc.hidden ||
        (media.matches(REDUCE_MOTION_QUERY) || media.matches("(forced-colors: active)"))
      )
        return;
      event.stopPropagation();
      event.preventDefault();
      switchTheme(event, cube);
    }
    function ThemeButton() {
      const currentScheme = React.useSyncExternalStore(subscribe, getSnapshot, getSnapshot).split(":")[0],
        dark = currentScheme === "dark",
        label = themeLabel(dark),
        glyph = createElement(ThemeGlyph, {
          scheme: currentScheme,
        }),
        sharedProps = {
          className: "csb-theme-toggle-btn",
          "aria-label": label,
          "aria-pressed": dark,
          "data-csb-theme-toggle-btn": currentScheme,
          onClick: (event) => switchTheme(event),
        },
        button = Button
          ? createElement(Button, { size: "sm", ...sharedProps }, glyph)
          : createElement("button", { type: "button", title: label, ...sharedProps }, glyph);
      return Tooltip
        ? createElement(
            Tooltip,
            {
              label,
              side: "bottom",
              delayMs: 450,
              portal: true,
            },
            button,
          )
        : button;
    }
    const mounts = new Map();
    let mountTask = 0;
    const unmountButton = (header, mount) => {
        mounts.delete(header);
        try {
          mount.root?.unmount?.();
        } catch {}
        try {
          mount.seat.remove();
        } catch {}
      },
      syncButtons = () => {
        mountTask = 0;
        const headers = Array.from(doc.querySelectorAll('#root header [class*="_titleRow"]')).filter(
            liveUiElement,
          ),
          liveHeaders = new Set(headers);
        for (const [header, mount] of [...mounts.entries()])
          (!liveHeaders.has(header) || !header.isConnected || !mount.seat.isConnected) &&
            unmountButton(header, mount);
        for (const [, mount] of mounts.entries()) {
          const glyphs = resolveHostThemeGlyphs(doc);
          if (glyphs.fromHost) {
            const svg = mount.seat?.querySelector?.(".csb-theme-morph");
            syncHostSvg(svg, glyphs);
          }
        }
        for (const header of headers) {
          if (mounts.has(header)) continue;
          const container = doc.createElement("div");
          container.className = "csb-theme-toggle-seat";
          container.setAttribute("data-csb-theme-toggle", "");
          const record = {
            seat: container,
            root: null,
          };
          mounts.set(header, record);
          header.appendChild(container);
          let root = null;
          if (typeof ReactDOMClient?.createRoot == "function")
            ((root = ReactDOMClient.createRoot(container)),
              (record.root = root),
              root.render(createElement(ThemeButton)));
          else {
            const button = doc.createElement("button");
            button.type = "button";
            button.className = "csb-theme-toggle-btn";
            button.addEventListener("click", (event) => switchTheme(event));
            const renderIcon = () => {
              const currentScheme = readScheme(),
                dark = currentScheme === "dark",
                glyphs = resolveHostThemeGlyphs(doc),
                label = themeLabel(dark);
              cse.style.attribute(button, "aria-label", label);
              cse.style.attribute(button, "aria-pressed", String(dark));
              cse.style.attribute(button, "data-csb-theme-toggle-btn", currentScheme);
              button.title = label;
              let svg = button.querySelector(".csb-theme-morph");
              svg ||
                ((svg = createSvgEl(
                  doc,
                  {
                    class: "csb-theme-morph",
                    "data-cs-host-glyph": glyphs.fromHost ? "1" : "0",
                    width: 18,
                    height: 18,
                    style: "--cs-theme-phase:" + (dark ? 1 : 0),
                    viewBox: glyphs.viewBox,
                    fill: "none",
                    stroke: "currentColor",
                    "stroke-width": glyphs.strokeWidth,
                    "stroke-linecap": "round",
                    "stroke-linejoin": "round",
                    "shape-rendering": "geometricPrecision",
                    "aria-hidden": "true",
                  },
                  [
                    [
                      "g",
                      {
                        class: "csb-theme-sun",
                      },
                      [
                        [
                          "path",
                          {
                            class: "csb-theme-body",
                            d: glyphs.shapeAt(currentScheme === "dark" ? 1 : 0),
                            "data-cs-shape-t": currentScheme === "dark" ? "1" : "0",
                            "vector-effect": "non-scaling-stroke",
                          },
                        ],
                        [
                          "g",
                          {
                            class: "csb-theme-rays",
                          },
                          glyphs.rays.map((n) => [
                            "path",
                            {
                              d: n,
                              "vector-effect": "non-scaling-stroke",
                            },
                          ]),
                        ],
                      ],
                    ],
                  ],
                )),
                button.replaceChildren(svg));
              syncHostSvg(svg, glyphs);
              svg && cse.style.attribute(svg, "data-scheme", currentScheme);
            };
            renderIcon();
            const unsubscribeIcon = subscribe(renderIcon);
            container.appendChild(button);
            root = {
              unmount: unsubscribeIcon,
            };
          }
          record.root = root;
        }
        if (mounts.size > 0) scheduleThemePrewarm();
      },
      scheduleButtons = () => {
        mountTask || (mountTask = cse.schedule(syncButtons));
      },
      dispose = () => {
        if ((requestId++, (pendingScheme = null), mountTask && cse.cancel(mountTask), activeTransition)) {
          try {
            activeTransition.skipTransition?.();
          } catch {}
          activeTransition = null;
        }
        clearRipple();
        for (const [header, mount] of [...mounts.entries()]) unmountButton(header, mount);
        subscribers.clear();
      };
    return (
      scope.own(dispose),
      scope.listen(doc, "pointerdown", ripplePointerDown, true),
      scope.listen(doc, "pointerup", ripplePointerUp, true),
      scope.listen(doc, "pointercancel", resetCapturedPress, true),
      scope.listen(doc, "click", ripplePointerClick, true),
      scope.listen(doc, "click", settingsClick, true),
      cse.onActivity ? scope.own(cse.onActivity(activity)) : scope.listen(doc, "visibilitychange", activity),
      scope.own(
        domBus.subscribe(
          ($) =>
            domBus.recordClosest($, "[data-chat-flow-kind]")
              ? false
              : domBus.changesStructure($, headerSelector),
          scheduleButtons,
          MUTATION_CHILD,
        ),
      ),
      syncButtons(),
      () => scope.dispose()
    );
    function activity() {
        if (!cse.paused?.() && doc.visibilityState !== "hidden") return scheduleButtons();
        if (activeTransition) {
          try {
            activeTransition.skipTransition?.();
          } catch {}
          const target = pendingScheme;
          const hadOrigin = rippleOrigin;
          requestId++;
          activeTransition = null;
          pendingScheme = null;
          clearRipple();
          if (target) applyTheme(target);
          if (hadOrigin) morphBody(scheme === "dark" ? 1 : 0);
        }
    }
  }
  return {
    installThemeToggle,
  };
}
