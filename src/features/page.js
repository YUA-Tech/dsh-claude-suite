export default function initPage(cseModule, selectorsModule) {
  const { MUTATION_ATTR, MUTATION_CHILD } =
      cseModule,
    {
      CHAT_FLOW_SELECTOR,
      GHOST_ATTR,
      OWN_MUTATION_SELECTOR,
      liveUiElement,
      sanitizeCloneTree,
    } = selectorsModule,
    settingsModal = '[data-shortcut-modal="settings"]',
    settingsSection = '[data-slot="settings.section"]',
    settingsItems = settingsSection + " > [data-slot-item]",
    settingsContents = settingsItems + " > *",
    enterEasing = "cubic-bezier(.22,.61,.36,1)",
    exitEasing = "cubic-bezier(.4,0,.65,1)",
    mainSlot = '[data-slot="main"]',
    dockContent = "[data-dockkit-content]",
    taskManager = '[data-testid="task-manager-page"]',
    tabPanel = '[role="tabpanel"]',
    pluginPanel = "[data-plugin-panel]",
    pluginBody = "[data-plugin-body]",
    pluginSurfaces = pluginPanel + ", " + pluginBody,
    conversationSlot = '[data-slot="main.conversation"]',
    s = '[data-slot="conversation.view"]',
    h = pluginPanel + ", " + taskManager,
    a = "data-claude-global-panel",
    v =
      settingsSection +
      ", " +
      mainSlot +
      ", " +
      dockContent +
      ", " +
      taskManager +
      ", " +
      tabPanel +
      ", " +
      pluginSurfaces +
      ", " +
      s +
      ", " +
      settingsModal,
    r =
      '[data-plugin-body], [class*="_pageScroll"], [class*="_tabHostBody"], [class*="_contentScroll"]',
    z =
      '[data-shortcut-modal="settings"] :is(nav, aside, [role="tablist"], [class*="_nav"], [class*="_sidebar"]), [role="tab"], .csb-panels, .csb-rail, [data-global-panel], ' +
      h,
    Y = 3200;
  function H(b, u, t) {
    for (let index = 0; index < b.length; index++) {
      const y = b[index];
      if (
        !(y.nodeType !== 1 || y.hasAttribute(GHOST_ATTR)) &&
        (u || y.matches(v) || (t && y.childElementCount && y.querySelector(v)))
      )
        return !0;
    }
    return !1;
  }
  function installClaudePageMotion(
    b,
    { env: u, cse: t, domBus: o, spatial: y = null },
  ) {
    const document = u.document;
    if (typeof u.Element?.prototype?.animate != "function") return () => {};
    const L = t.resources.scope(),
      l = new Map(),
      c = new WeakMap();
    let d = 0,
      A = 0;
    const R = (O) =>
        Array.from(O.children).filter(
          (n) =>
            !n.hasAttribute(GHOST_ATTR) &&
            !n.hidden &&
            n.getAttribute("aria-hidden") !== "true",
        ),
      Z = (O) => R(O)[0],
      fe = (O, n, w) =>
        O.kids?.length > 0 &&
        w.length > 0 &&
        !O.kids.some((M) => M.parentElement === n),
      T = (O, n) =>
        n.hasAttribute("data-global-panel") ||
        (!!O.querySelector(h) && !O.querySelector(conversationSlot));
    function xe() {
      const O = [],
        n = new Set(),
        w = (M) => {
          (O.push(M), n.add(M.owner));
        };
      for (const M of document.querySelectorAll(settingsSection)) {
        if (!liveUiElement(M)) continue;
        const re = M.closest(settingsModal);
        if (!re) continue;
        let parentElement = M.parentElement;
        for (; parentElement !== re && u.getComputedStyle(parentElement).display === "contents";)
          parentElement = parentElement.parentElement;
        let He = Z(M);
        (He?.matches(settingsItems) &&
          u.getComputedStyle(He).display === "contents" &&
          (He = Z(He)),
          w({
            owner: re,
            viewport: parentElement,
            node: He,
            section: !0,
          }));
      }
      for (const M of document.querySelectorAll("#root " + mainSlot)) {
        if (!liveUiElement(M)) continue;
        const parentElement = M.parentElement;
        if (!parentElement) continue;
        const he = T(M, parentElement);
        (t.style.toggleAttribute(parentElement, a, he),
          w({
            owner: parentElement,
            viewport: parentElement,
            node: he ? Z(M) : null,
            section: !1,
          }));
      }
      for (const M of document.querySelectorAll(
        "#root " + dockContent + ':not([aria-hidden="true"])',
      )) {
        if (M.closest("[data-claude-ghost]")) continue;
        const re = M.parentElement?.parentElement;
        if (!re) continue;
        const he = M.querySelector('[class*="_tabHostBody"]');
        if (!he) continue;
        let He = c.get(re);
        He || c.set(re, (He = new Map()));
        const De = M.dataset.dockkitPane || M.dataset.dockkitColumn;
        (He.has(De) || He.set(De, {}),
          w({
            key: He.get(De),
            owner: re,
            viewport: he,
            node: he,
            section: !0,
          }));
      }
      for (const M of document.querySelectorAll(taskManager)) {
        if (M.closest("[data-claude-ghost]")) continue;
        const re = M.querySelector(":scope > aside:not([hidden])");
        w({
          owner: M,
          viewport: re || M,
          node: re,
          section: !0,
        });
      }
      for (const M of document.querySelectorAll(
        '[data-shortcut-modal="settings"] [role="tabpanel"], [data-global-panel] [role="tabpanel"], [data-claude-global-panel] [role="tabpanel"]',
      )) {
        if (
          M.closest("[data-claude-ghost]") ||
          M.hidden ||
          M.getAttribute("aria-hidden") === "true"
        )
          continue;
        const parentElement = M.parentElement;
        !n.has(parentElement) &&
          !M.closest(pluginBody) &&
          w({
            owner: parentElement,
            viewport: M,
            node: M,
            section: !0,
            swapped: !0,
            viewId: M.getAttribute("aria-labelledby") || M.id,
          });
      }
      for (const M of document.querySelectorAll("#root " + pluginPanel)) {
        if (M.closest("[data-claude-ghost]")) continue;
        const re = M.querySelector(":scope > " + pluginBody);
        if (!re) continue;
        const parentElement = re.parentElement;
        !parentElement ||
          n.has(parentElement) ||
          w({
            owner: parentElement,
            viewport: parentElement,
            node: re,
            section: !1,
            swapped: !0,
          });
      }
      for (const M of document.querySelectorAll("#root " + s)) {
        if (M.closest("[data-claude-ghost]")) continue;
        const parentElement = M.parentElement;
        !parentElement ||
          n.has(parentElement) ||
          w({
            owner: parentElement,
            viewport: parentElement,
            node: Z(M),
            section: !0,
          });
      }
      return O;
    }
    function Te(O, n = t.geometry?.rect || ((w) => w.getBoundingClientRect())) {
      if (!O.node?.isConnected || O.entry) return;
      const w = n(O.node),
        M = n(O.viewport);
      if (w.width < 2 || w.height < 2 || M.width < 2 || M.height < 2) return;
      const re = [O.node, ...O.node.querySelectorAll(r)];
      O.geometry = {
        rect: w,
        clip: M,
        scroll: re.map((he) => [he.scrollLeft, he.scrollTop]),
      };
    }
    const $e = () => {
        ((d = 0),
          t.geometry.measure((O) => {
            for (const n of l.values()) Te(n, O);
          }));
      },
      et = () => {
        !d && l.size && (d = t.schedule($e, "read"));
      },
      Qe =
        typeof u.ResizeObserver == "function"
          ? L.observer(u.ResizeObserver, et)
          : null;
    function de(O) {
      (O.entry?.cancel(), (O.entry = null));
    }
    function ne(O) {
      O.exit &&
        (O.exit.animation.cancel(), O.exit.layer.remove(), (O.exit = null));
    }
    function $(O) {
      if (!O.swapped) return O.node.cloneNode(!0);
      const n = O.node.cloneNode(!1);
      for (const w of O.kids) n.append(w.cloneNode(!0));
      return n;
    }
    function ze(O, n, w, M, re, he, He) {
      const { node, owner, geometry } = O;
      if (!node || !geometry || n < 0.22 || !owner.isConnected) return !1;
      const we = owner.matches(settingsModal);
      if ((ne(O), He === 0)) return "budget";
      const Me = O.swapped ? O.kids : [node],
        Ne = t.planClone(Me, He, O.swapped ? 1 : 0, O.swapped ? node : null);
      if (t.enabled()) {
        if (!Ne) return "budget";
      } else {
        let pe = 0;
        for (const ee of Me) {
          const Fe = document.createTreeWalker(ee, 1);
          if (++pe > He) return "budget";
          for (; Fe.nextNode();) if (++pe > He) return "budget";
        }
        if (!t.legacyCloneSafe(Me, O.swapped ? node : null)) return "budget";
      }
      const { rect, clip, scroll } = geometry,
        container = document.createElement("div");
      ((container.className = "claude-ghost"),
        (container.inert = !0),
        container.setAttribute("aria-hidden", "true"),
        container.setAttribute(GHOST_ATTR, "page"),
        Object.assign(container.style, {
          left: "0px",
          top: "0px",
          width: clip.width + "px",
          height: clip.height + "px",
          maxWidth: "none",
          maxHeight: "none",
          minWidth: "0",
          minHeight: "0",
          margin: "0",
          padding: "0",
          border: "0",
          boxSizing: "border-box",
          flex: "0 0 auto",
        }));
      let E;
      try {
        owner.append(container);
        const bounds = container.getBoundingClientRect();
        if (
          ((container.style.left = clip.left - bounds.left + "px"),
          (container.style.top = clip.top - bounds.top + "px"),
          (E = $(O)),
          sanitizeCloneTree(E),
          we)
        )
          for (const Fe of E.querySelectorAll(
            'textarea, input:not([type="number"], [type="range"], [type="radio"], [type="checkbox"], [type="button"])',
          ))
            ((Fe.defaultValue = ""), (Fe.value = ""));
        (E.removeAttribute("aria-hidden"),
          (E.hidden = !1),
          Object.assign(E.style, {
            position: "absolute",
            margin: "0",
            boxSizing: "border-box",
            left: rect.left - clip.left + "px",
            top: rect.top - clip.top + "px",
            width: rect.width + "px",
            height: rect.height + "px",
            minWidth: "0",
            minHeight: "0",
          }),
          container.append(E));
        const ee = [E, ...E.querySelectorAll(r)];
        for (let index = 0; index < ee.length; index++)
          scroll[index] && ([ee[index].scrollLeft, ee[index].scrollTop] = scroll[index]);
        t.finishClone(Ne);
      } catch (error) {
        return (
          container.remove(),
          console.warn("[claude-suite] page exit copy failed:", error),
          "budget"
        );
      }
      let k;
      try {
        k = t.motion.animate(
          E,
          [
            {
              opacity: n,
              filter: "blur(" + w + "px)",
              translate: "0 " + (we ? 0 : M) + "px",
            },
            {
              opacity: 0,
              filter: we ? "blur(4px)" : "blur(3px)",
              translate: we ? "0 0" : "0 -4px",
            },
          ],
          {
            id: "claude-page-exit",
            duration: re,
            easing: he,
            fill: "both",
          },
          "page-exit",
        );
      } catch {
        return (container.remove(), !1);
      }
      O.exit = {
        layer: container,
        animation: k,
      };
      const oe = () => {
        O.exit?.animation === k && ne(O);
      };
      return (k.finished.then(oe, oe), !0);
    }
    function at() {
      const O = xe(),
        n = new Set();
      for (const Me of O) {
        const Ne = l.get(Me.key || Me.owner);
        Ne &&
          (Ne.node !== Me.node ||
            (Me.swapped &&
              (Ne.viewId !== Me.viewId || fe(Ne, Me.node, R(Me.node))))) &&
          n.add(Me.owner);
      }
      const {
          scale,
          ease,
          exitEase,
          tabEnter,
          tabExit,
          pageEnter,
          pageExit,
          budget,
        } = b.pageTiming(Y),
        we = new Set();
      for (const Me of O) {
        const {
          owner,
          viewport,
          node,
          section,
          viewId,
          swapped: E = !1,
          key: k = owner,
        } = Me;
        we.add(k);
        const oe = l.get(k),
          pe = E ? R(node) : null;
        if (
          oe &&
          oe.node === node &&
          oe.viewport === viewport &&
          (!E || (oe.viewId === viewId && !fe(oe, node, pe)))
        ) {
          E && (oe.kids = pe);
          continue;
        }
        oe && Qe?.unobserve(oe.viewport);
        const ee = oe || {
          owner,
        };
        let Fe = !1;
        for (const tt of n)
          if (tt !== owner && tt.contains(owner)) {
            Fe = !0;
            break;
          }
        if (
          scale > 0 &&
          (oe || (!section && node && !E)) &&
          !owner.closest(
            "[data-claude-surface-phase], [data-dragging], [data-animating], [data-claude-ghost]",
          ) &&
          !Fe
        ) {
          const tt = owner.matches(settingsModal),
            S = tt ? 4 : 3,
            W = oe?.entry?.effect.getComputedTiming().progress ?? 1,
            ce = (section ? tabExit : pageExit) * scale * Math.max(0.82, Math.min(1, W)),
            Ae = ze(ee, W, (1 - W) * S, (1 - W) * 4, ce, tt ? exitEasing : exitEase, budget),
            Ge = Ae === !0 || (Ae === !1 && !!ee.exit);
          if (
            (de(ee),
            (ee.node = node),
            (ee.viewport = viewport),
            (ee.swapped = E),
            (ee.kids = pe),
            (ee.viewId = viewId),
            (ee.geometry = null),
            Te(ee),
            node && ee.geometry)
          ) {
            const pt = (section && !tt ? tabEnter : pageEnter) * scale,
              Q = Ge && !tt ? 25 * scale : 0;
            try {
              const be = t.motion.animate(
                node,
                [
                  {
                    opacity: 0,
                    filter: "blur(" + S + "px)",
                    translate: tt ? "0 0" : "0 4px",
                  },
                  {
                    opacity: 1,
                    filter: "blur(0px)",
                    translate: "0 0",
                  },
                ],
                {
                  id: "claude-page-enter",
                  duration: pt - Q,
                  delay: Q,
                  easing: tt ? enterEasing : ease,
                  fill: "both",
                },
                "page-enter",
              );
              ((ee.entry = be),
                be.finished.then(
                  () => {
                    ee.entry === be && (de(ee), Te(ee));
                  },
                  () => {
                    ee.entry === be && de(ee);
                  },
                ));
            } catch {
              (de(ee), ne(ee));
            }
          }
        } else
          (de(ee),
            ne(ee),
            (ee.node = node),
            (ee.viewport = viewport),
            (ee.swapped = E),
            (ee.kids = pe),
            (ee.viewId = viewId),
            (ee.geometry = null),
            Te(ee));
        (Qe?.observe(viewport), l.set(k, ee));
      }
      for (const [Me, Ne] of l)
        we.has(Me) ||
          (de(Ne), ne(Ne), Qe?.unobserve(Ne.viewport), l.delete(Me));
    }
    function Re(O) {
      const n = o.mutationElement(O);
      if (!n || o.recordClosest(O, OWN_MUTATION_SELECTOR)) return !1;
      if (O.type === "attributes")
        return O.attributeName === "data-global-panel"
          ? !!n.querySelector(":scope > " + mainSlot)
          : O.attributeName === "aria-labelledby"
            ? n.matches(tabPanel)
            : (O.attributeName === "aria-hidden" ||
                O.attributeName === "hidden") &&
              n.matches(dockContent + ", " + tabPanel + ", " + settingsItems + ", " + settingsContents);
      if (O.type !== "childList") return !1;
      if (n.matches(v + ", " + settingsItems))
        return H(O.addedNodes, !0, !1) || H(O.removedNodes, !0, !1);
      const w = !o.recordClosest(O, CHAT_FLOW_SELECTOR);
      return H(O.addedNodes, !1, w) || H(O.removedNodes, !1, w);
    }
    const Ke = (O) => {
        (O?.target?.nodeType === 1
          ? O.target
          : O?.target?.parentElement
        )?.closest?.(z) && (d && t.cancel(d), $e());
      },
      Pe = () => {
        for (const O of l.values()) (de(O), ne(O));
        et();
      },
      se = L.own(o.subscribe(Re, at, MUTATION_CHILD | MUTATION_ATTR)),
      ke = L.own(b.onReset(Pe)),
      Oe = y ? L.own(y.onLayoutShift(et)) : () => {},
      i = (O) => {
        if (O?.nodeType) {
          for (const n of l.values())
            if (n.viewport?.contains?.(O)) {
              (A && u.clearTimeout?.(A),
                typeof u.setTimeout == "function"
                  ? (A = u.setTimeout(() => {
                      ((A = 0), et());
                    }, 120))
                  : et());
              break;
            }
        }
      },
      C = (O) => {
        if (!(O.ctrlKey || !O.target?.nodeType))
          for (const n of l.values())
            n.viewport?.contains?.(O.target) && (de(n), ne(n));
      };
    let F = () => {};
    return (
      y?.onScroll
        ? (F = L.own(y.onScroll((O) => i(O))))
        : L.listen(document, "scroll", (event) => i(event.target), {
            capture: !0,
            passive: !0,
          }),
      L.listen(document, "wheel", C, {
        capture: !0,
        passive: !0,
      }),
      L.listen(document, "click", Ke, !0),
      L.listen(document, "keydown", Ke, !0),
      at(),
      () => {
        (A && (u.clearTimeout?.(A), (A = 0)),
          L.dispose(),
          se(),
          ke(),
          Oe(),
          F(),
          Qe?.disconnect());
        for (const O of l.values()) (de(O), ne(O));
        for (const O of document.querySelectorAll("[" + a + "]")) O.removeAttribute(a);
        (d && t.cancel(d), l.clear());
      }
    );
  }
  return {
    installClaudePageMotion,
  };
}
