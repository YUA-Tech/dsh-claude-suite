export default function initLife(
  cseModule,
  selectorsModule,
  homeModule,
  pageModule,
  policyModule,
  surfaceModule,
) {
  const { MUTATION_CHILD } = cseModule,
    {
      CHAT_FLOW_SELECTOR,
      ENTER_ATTR,
      FLOW_KIND,
      OVERLAY_SELECTOR,
      OWN_MUTATION_SELECTOR,
      VIEW_ATTR,
      isElement,
      liveUiElement,
      overlaysInside,
    } = selectorsModule,
    { installHomeTransitions } = homeModule,
    { installClaudePageMotion } = pageModule,
    { createClaudeMotionPolicy } = policyModule,
    { createClaudeSurfaceMotion } = surfaceModule,
    p = new Set(["user", "assistant-step"]),
    N = 700,
    X = 900,
    q = 500,
    j = 420,
    G = '[data-slot="conversation.chat.flow"], [data-phase]';
  function installClaudeLife({
    env: s,
    cse: h,
    domBus: a,
    media: v,
    cssCompute: r = null,
    spatial: z = null,
  }) {
    const document = s.document,
      H = h.resources.scope(),
      K = createClaudeMotionPolicy({
        env: s,
        media: v,
        cssCompute: r,
        spatial: z,
      });
    H.own(() => K.dispose());
    const b = createClaudeSurfaceMotion(K, {
      env: s,
      cse: h,
      domBus: a,
      media: v,
      spatial: z,
    });
    H.own(() => b.dispose());
    const u = installClaudePageMotion(K, {
      env: s,
      cse: h,
      domBus: a,
      spatial: z,
    });
    H.own(u);
    const t = installHomeTransitions(K, {
      env: s,
      cse: h,
      domBus: a,
      spatial: z,
    });
    H.own(() => t.dispose());
    let o = 0,
      y = 0,
      x = -1 / 0,
      L = !0;
    const l = new Map();
    let c = null;
    const d = (Te, $e) => (s.setTimeout || setTimeout)(Te, $e),
      A = (Te) => (s.clearTimeout || clearTimeout)(Te),
      R = () => {
        (A(y), c?.removeAttribute(VIEW_ATTR), (c = null));
        for (const [Te, $e] of l) (A($e), Te.removeAttribute(ENTER_ATTR));
        l.clear();
      };
    H.own(K.onReset(R));
    H.own(R);
    function fe() {
      o = s.performance.now() + N;
    }
    function T() {
      const now = s.performance.now();
      if (now - x < q) return;
      x = now;
      const $e = document.getElementById("root") || document.body;
      if (!$e || typeof $e.setAttribute != "function") return;
      const et = L ? "boot" : "switch";
      if (
        ((L = !1),
        et === "switch" &&
          $e.querySelector &&
          !$e.querySelector(
            '[class*="_composerHero"],[data-slot="conversation.hero.brand.mark"]',
          ))
      ) {
        (A(y), c?.removeAttribute(VIEW_ATTR), (c = null));
        return;
      }
      (c && c !== $e && c.removeAttribute(VIEW_ATTR),
        (c = $e),
        h.style.attribute($e, VIEW_ATTR, et),
        A(y),
        (y = d(() => {
          ($e.removeAttribute(VIEW_ATTR), c === $e && (c = null));
        }, X)));
    }
    function xe(Te) {
      let $e = 0,
        et = 0,
        Qe = !1,
        de = !1;
      const ne = new Set(),
        $ = new Set(),
        ze = new Set();
      for (let index = 0; index < Te.length; index++) {
        const ke = Te[index],
          Oe = a.recordClosest(ke, '[data-claude-composer-menu="model"]');
        Oe?.isConnected && ze.add(Oe);
        let i = 0,
          C = !1;
        for (const F of ke.addedNodes)
          if (!(!isElement(F) || !liveUiElement(F))) {
            (F.matches(G) && (Qe = !0),
              F.matches(`[${FLOW_KIND}]`) && ($e++, (C = !0)));
            for (const O of overlaysInside(F)) $.add(O);
          }
        for (const F of ke.removedNodes)
          if (!(!isElement(F) || !liveUiElement(F))) {
            (i++,
              (F.matches(G) || (F.childElementCount && F.querySelector(G))) &&
                (Qe = !0),
              F.matches(`[${FLOW_KIND}]`)
                ? et++
                : F.childElementCount &&
                  (et += F.querySelectorAll(`[${FLOW_KIND}]`).length));
            for (const O of overlaysInside(F)) ne.add(O);
          }
        i > 0 && C && (de = !0);
      }
      (($e >= 3 || et >= 3 || Qe || de) && fe(),
        (Qe || (et >= 3 && $e >= 3)) && K.read().scale > 0 && T());
      const Re = [];
      for (const se of $) se.isConnected && Re.push(se);
      const Ke = Re.length
        ? Re.every(b.isComposerPopup)
          ? "composer"
          : !0
        : !1;
      for (const se of ne) se.isConnected || b.close(se, Ke);
      ne.size && b.pruneOrigins();
      for (const se of Re) {
        for (const Oe of se.querySelectorAll(
          '[data-anchor-side]:is([role="menu"], [role="listbox"], [data-trigger-menu])',
        ))
          b.spatialOrigin(Oe);
        const ke = se.parentElement?.closest(OVERLAY_SELECTOR);
        !ke ||
        ke.matches('[role="dialog"]') ||
        se.matches('[role="dialog"], [data-shortcut-modal="settings"]')
          ? b.open(se)
          : b.spatialOrigin(se);
      }
      for (const se of ze) se.isConnected && b.swapModelPane(se);
      if (!(s.performance.now() < o || !$e || K.read().scale === 0))
        for (let index = 0; index < Te.length; index++)
          for (const ke of Te[index].addedNodes) {
            if (
              !isElement(ke) ||
              !liveUiElement(ke) ||
              !ke.hasAttribute?.(FLOW_KIND) ||
              !p.has(ke.getAttribute(FLOW_KIND))
            )
              continue;
            const parentElement = ke.parentElement;
            if (!parentElement) continue;
            const children = parentElement.children;
            let C = -1;
            for (let F = children.length - 1, O = 0; F >= 0 && O < 3; F--, O++)
              if (children[F] === ke) {
                C = F;
                break;
              }
            C < 0 ||
              C < children.length - 2 ||
              !ke.isConnected ||
              (ke.setAttribute(ENTER_ATTR, ""),
              A(l.get(ke)),
              l.set(
                ke,
                d(() => {
                  (l.delete(ke), ke.removeAttribute(ENTER_ATTR));
                }, j),
              ));
          }
    }
    return (
      H.own(
        a.subscribe(
          (Te) => {
            if (a.recordClosest(Te, OWN_MUTATION_SELECTOR)) return !1;
            if (
              a.recordClosest(Te, CHAT_FLOW_SELECTOR) &&
              !a.changesStructure(Te, OVERLAY_SELECTOR)
            )
              return !1;
            if (Te.type === "childList") {
              let $e = !1;
              for (let index = 0; index < Te.addedNodes.length; index++)
                if (Te.addedNodes[index].nodeType === 1) {
                  $e = !0;
                  break;
                }
              if (!$e) {
                for (let index = 0; index < Te.removedNodes.length; index++)
                  if (Te.removedNodes[index].nodeType === 1) {
                    $e = !0;
                    break;
                  }
              }
              if (!$e) return !1;
            }
            return !0;
          },
          xe,
          MUTATION_CHILD,
        ),
      ),
      H.own(() => {
        const elementById = document.getElementById?.("root");
        elementById &&
          typeof elementById.removeAttribute == "function" &&
          elementById.removeAttribute(VIEW_ATTR);
      }),
      () => H.dispose()
    );
  }
  return {
    installClaudeLife,
  };
}
