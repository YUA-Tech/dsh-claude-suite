import { createInputInk } from "../engine/inputInk.js";
const CASCADE_ATTR = "data-claude-cascade";
const INPUT_READY_ATTR = "data-claude-input-ready";
const CASCADE_EVENT = "claude-suite:cascade";
export default function initHome(
  studio,
  poseModule,
  cseModule,
  selectorsModule,
  spatialModule,
) {
  const { MUTATION_ATTR, MUTATION_CHILD } =
      cseModule,
    {
      REST_POSE,
      projectRectPose,
      transformPoseVelocity,
      visualRectFromPose,
    } = spatialModule,
    {
      CHAT_FLOW_SELECTOR,
      GHOST_ATTR,
      HERO_SELECTOR,
      HOME_STRUCTURE,
      OWN_MUTATION_SELECTOR,
      isComposing,
      isElement,
      liveUiElement,
    } = selectorsModule,
    { samplePoseTrack } = poseModule,
    HOME_ENTER_ATTR = "data-claude-home-enter",
    SHARED_MORPH_ATTR = "data-claude-shared-morph",
    q = "[data-composer-card]",
    j = '[data-composer-card] button[class*="_primary"]',
    G = 'button[class*="_newSession"], .csb-new, .csb-rail-btn[data-csb-new]',
    _ = "[data-dockkit-pane]",
    s = '[data-slot="main.conversation"]',
    h = '[hidden], [aria-hidden="true"], [inert]',
    a = "composer:shared:",
    v = 650,
    z = 480,
    Y = 0.55,
    H = 1.85,
    K = 0.45,
    b = 2.2,
    u = 0.08,
    t = 0.12;
  function installHomeTransitions(
    y,
    { env: x, cse: L, domBus: l, spatial: c = null },
  ) {
    const document = x.document,
      A = x.getComputedStyle || globalThis.getComputedStyle,
      R = L.resources.scope(),
      Z = () => x.performance?.now?.() ?? Date.now(),
      fe = (E, k) => (x.setTimeout || setTimeout)(E, k),
      T = (E) => {
        E && (x.clearTimeout || clearTimeout)(E);
      },
      xe = new WeakMap(),
      Te = new WeakSet(),
      $e = new Map();
    let et = 0,
      Qe = 0,
      de = !1,
      coldBooted = !1;
    const ne = (E) => !!(E?.isConnected && liveUiElement(E) && !E.closest?.(h)),
      $ = () => document.getElementById("root") || document.body,
      ze = (E) => E?.closest?.(_) || E?.closest?.(s) || $();
    function at(E) {
      let k = xe.get(E);
      if (!k) {
        const oe = E.dataset?.dockkitPane || E.dataset?.dockkitColumn || E.id;
        ((k = oe ? `${oe}:${++et}` : `pane:${++et}`), xe.set(E, k));
      }
      return k;
    }
    function Re(E) {
      let k = $e.get(E);
      if (!k) {
        const oe = at(E);
        ((k = {
          pane: E,
          paneKey: oe,
          anchorKind: a + oe,
          viewMode: "unknown",
          hasBootedHome: Te.has(E),
          enterTimer: 0,
          enterGen: 0,
          activeMorph: null,
          pendingMorph: null,
          pendingTimer: 0,
          pendingObserver: null,
          pendingTarget: null,
        }),
          $e.set(E, k));
      }
      return k;
    }
    function Ke(E) {
      if (E.pane?.hasAttribute?.(CASCADE_ATTR)) {
        E.pane.removeAttribute(CASCADE_ATTR);
        try {
          document.dispatchEvent(new x.Event(CASCADE_EVENT));
        } catch {}
      }
    }
    function Pe(E, k, oe) {
      E.pane.setAttribute(CASCADE_ATTR, oe ? k + " morph" : k);
      try {
        document.dispatchEvent(new x.Event(CASCADE_EVENT));
      } catch {}
    }
    // Paint only the inserted range. Never wrap editable text or change selection.
    let ink;
    let fieldFade;
    function clearInk() {
      fieldFade?.cancel();
      fieldFade = null;
      ink?.clear();
    }
    R.own(clearInk);
    R.listen(document, "visibilitychange", () => { if (document.hidden) clearInk(); });
    function typeInk(event) {
      const field = event.target.closest?.("[data-composer-input]");
      if (!field || event.isComposing || event.inputType !== "insertText" ||
          !event.data || event.data.length > 16 || studio.blocked("composer") ||
          studio.blocked("home") || document.hidden || !y.read().scale ||
          document.documentElement.matches('[data-claude-cse-motion-policy="quiet"],[data-cs-paused]')) return;
      if (!field.isContentEditable) {
        // Textarea internals are opaque. Only soften the first character.
        if (field.value === event.data && field.animate) {
          fieldFade?.cancel();
          fieldFade = L.motion.animate(field, [{opacity:.68},{opacity:1}],
            {duration:140*y.read().scale, easing:"ease-out"}, "composer", true);
          const current = fieldFade;
          const done = () => { if (current === fieldFade) fieldFade = null; };
          current?.finished?.then(done, done);
        }
        return;
      }
      if (!x.CSS?.highlights || !x.Highlight || !x.StaticRange) return;
      const selection = document.getSelection(), node = selection?.focusNode;
      if (!selection?.isCollapsed || node?.nodeType !== 3 || !field.contains(node)) return;
      const end = selection.focusOffset, start = end - event.data.length;
      if (start < 0 || node.data.slice(start,end) !== event.data) return;
      ink ??= createInputInk(x,L,Z);
      ink.add(node,start,event.data,45*y.read().scale);
    }
    function revealInput(E) {
      if (E?.enterTimer && !E.pane.hasAttribute(INPUT_READY_ATTR))
        E.pane.setAttribute(INPUT_READY_ATTR, "");
    }
    function se(E) {
      E.pane?.style?.removeProperty?.("--home-rise");
      E.pane?.removeAttribute?.(INPUT_READY_ATTR);
      (Ke(E),
        T(E.enterTimer),
        (E.enterTimer = 0),
        E.pane?.removeAttribute?.(HOME_ENTER_ATTR));
    }
    function ke(E) {
      if (!E.activeMorph) return;
      const activeMorph = E.activeMorph;
      ((E.activeMorph = null), activeMorph.cleanup());
    }
    function Oe(E) {
      (T(E.pendingTimer),
        (E.pendingTimer = 0),
        (E.pendingMorph = null),
        E.pendingObserver?.disconnect(),
        (E.pendingObserver = null),
        (E.pendingTarget = null));
    }
    function i(E) {
      (Oe(E), c?.consumeAnchor?.(E.anchorKind, v));
    }
    function C(E) {
      (i(E), ke(E), se(E), $e.delete(E.pane));
    }
    function F() {
      const E = [],
        k = new Set();
      if (typeof document?.querySelectorAll == "function") {
        const oe = document.querySelectorAll(_);
        for (let index = 0; index < oe.length; index++) {
          const Fe = oe[index];
          ne(Fe) && !k.has(Fe) && (k.add(Fe), E.push(Fe));
        }
        const pe = document.querySelectorAll(s);
        for (let index = 0; index < pe.length; index++) {
          const Fe = pe[index];
          !ne(Fe) || k.has(Fe) || Fe.closest?.(_) || (k.add(Fe), E.push(Fe));
        }
      }
      if (E.length === 0 && !document.querySelector?.(_ + ", " + s)) {
        const oe = $();
        oe && ne(oe) && E.push(oe);
      }
      return E;
    }
    const O = (E) => !!E?.closest?.(HERO_SELECTOR);
    function n(E) {
      if (typeof E?.querySelectorAll != "function") return null;
      for (const k of E.querySelectorAll(HERO_SELECTOR))
        if (
          ne(k) &&
          ze(k) === E &&
          !(typeof k.getClientRects == "function" && !k.getClientRects().length)
        )
          return k;
      return null;
    }
    function w(E, k) {
      if (!E?.isConnected || typeof E.querySelectorAll != "function")
        return null;
      for (const oe of E.querySelectorAll(q))
        if (ne(oe) && ze(oe) === E && O(oe) === k) return oe;
      return null;
    }
    function M(E, k) {
      if (de || studio.blocked("composer") || !E?.isConnected || !c) return !1;
      const oe = c.rectOf(E);
      if (!oe || oe.width < 40 || oe.height < 24) return !1;
      const pe = ze(E);
      if (!pe) return !1;
      const ee = Re(pe);
      ee.pendingMorph && i(ee);
      let Fe = "24px";
      try {
        const tt = A?.(E)?.borderRadius;
        tt && (Fe = tt);
      } catch {}
      return c.recordAnchor(ee.anchorKind, oe, {
        direction: k,
        sourceCard: E,
        paneKey: ee.paneKey,
        borderRadius: Fe,
      });
    }
    function re(E, k, oe) {
      if (
        studio.blocked("composer") ||
        !k?.isConnected ||
        typeof k.animate != "function" ||
        (oe.meta?.paneKey && oe.meta.paneKey !== E.paneKey)
      )
        return !1;
      const scale = y.read().scale;
      if (
        !scale ||
        document.visibilityState !== "visible" ||
        document.documentElement?.getAttribute("data-claude-cse-motion-policy") ===
          "quiet" ||
        !L.motion.allowDecoration()
      )
        return !1;
      const ee = c ? c.rectOf(k) : k.getBoundingClientRect();
      if (!ee || ee.width < 40 || ee.height < 24) return !1;
      let rect = oe.rect,
        tt = null,
        S = !1;
      if (E.activeMorph) {
        const activeMorph = E.activeMorph,
          Ra = samplePoseTrack(activeMorph.track, activeMorph.animation);
        (Ra?.pose &&
          activeMorph.toRect?.width &&
          activeMorph.toRect?.height &&
          ((rect = visualRectFromPose(activeMorph.toRect, Ra.pose)),
          (tt = transformPoseVelocity(Ra.velocity, activeMorph.toRect, ee)),
          (S = !0)),
          ke(E));
      }
      const W = L.geometry?.viewport
          ? L.geometry.viewport().width
          : x.innerWidth || 1280,
        ce = L.geometry?.viewport
          ? L.geometry.viewport().height
          : x.innerHeight || 800,
        Ae = E.pane !== $() && c?.rectOf ? c.rectOf(E.pane) : null,
        Ge = Ae
          ? Math.max(240, Math.min(z, Ae.width * 0.9))
          : Math.max(z, W * 0.5),
        pt = Ae ? Math.max(520, Ae.height * 0.92) : Math.max(760, ce * 0.92),
        Q = projectRectPose(ee, rect, 1),
        be = Math.hypot(Q.x, Q.y);
      if (
        Math.abs(Q.x) < 6 &&
        Math.abs(Q.y) < 6 &&
        Math.abs(Q.sx - 1) < 0.03 &&
        Math.abs(Q.sy - 1) < 0.03 &&
        !tt
      )
        return !1;
      const st =
          Math.abs(Q.x) > Ge ||
          Math.abs(Q.y) > pt ||
          Q.sx < Y ||
          Q.sx > H ||
          Q.sy < K ||
          Q.sy > b,
        vt = "cubic-bezier(.22, 1, .36, 1)",
        _t = oe.meta?.sourceCard === k;
      if (st) {
        const Qt = Math.sign(Q.y || 1) * 14,
          Ra = 200 * scale;
        k.setAttribute(SHARED_MORPH_ATTR, "active");
        let Yt;
        try {
          Yt = L.motion.animate(
            k,
            [
              {
                transform: `translate3d(0, ${Qt}px, 0)`,
                opacity: 0.78,
              },
              {
                transform: "translate3d(0, 0, 0)",
                opacity: 1,
              },
            ],
            {
              id: "claude-composer-shared-fallback",
              duration: Ra,
              easing: vt,
            },
            "composer-shared",
            !0,
          );
        } catch {
          return (k.removeAttribute(SHARED_MORPH_ATTR), !1);
        }
        const za = {
          target: k,
          proxy: null,
          animation: Yt,
          proxyAnim: null,
          track: null,
          toRect: ee,
          cleanup() {
            try {
              Yt.cancel();
            } catch {}
            k.removeAttribute(SHARED_MORPH_ATTR);
          },
        };
        E.activeMorph = za;
        const Na = () => {
          E.activeMorph === za &&
            ((E.activeMorph = null), k.removeAttribute(SHARED_MORPH_ATTR));
        };
        return (Yt.finished?.then?.(Na, Na), !0);
      }
      const Be = (260 + Math.min(1, be / 520) * 90) * scale,
        St =
          S && L.motion.retargetDuration
            ? Math.max(160 * scale, L.motion.retargetDuration(Be, be, 420, !0))
            : Be,
        Mt = Math.abs(Q.sx - 1) <= u && Math.abs(Q.sy - 1) <= t,
        zt = Mt
          ? {
              x: Q.x,
              y: Q.y,
              sx: Q.sx,
              sy: Q.sy,
              opacity: _t ? 1 : 0.9,
            }
          : {
              x: Q.x,
              y: Q.y,
              sx: 1,
              sy: 1,
              opacity: _t ? 1 : 0.88,
            },
        Ee = L.motion.poseTransition(zt, REST_POSE, St, vt, tt),
        yt = Ee.poses.map((Qt, Ra) => ({
          transform: Mt
            ? `translate3d(${Qt.x.toFixed(2)}px, ${Qt.y.toFixed(2)}px, 0) scale(${Qt.sx.toFixed(4)}, ${Qt.sy.toFixed(4)})`
            : `translate3d(${Qt.x.toFixed(2)}px, ${Qt.y.toFixed(2)}px, 0)`,
          opacity: Qt.opacity,
          offset: Ee.offsets[Ra],
        }));
      let Tt = null,
        qt = null,
        Ta = null;
      if (!_t && !Mt && document.body) {
        ((Tt = document.createElement("div")),
          (Tt.className = "claude-composer-morph-proxy"),
          (Tt.inert = !0),
          Tt.setAttribute("aria-hidden", "true"),
          Tt.setAttribute(GHOST_ATTR, "composer"),
          (Tt.style.width = `${ee.width}px`),
          (Tt.style.height = `${ee.height}px`),
          (Tt.style.borderRadius = oe.meta?.borderRadius || "24px"),
          (Tt.style.transformOrigin = "center center"),
          Ae
            ? ((qt = document.createElement("div")),
              (qt.inert = !0),
              qt.setAttribute("aria-hidden", "true"),
              qt.setAttribute(GHOST_ATTR, "composer-clip"),
              Object.assign(qt.style, {
                position: "fixed",
                left: `${Ae.left}px`,
                top: `${Ae.top}px`,
                width: `${Ae.width}px`,
                height: `${Ae.height}px`,
                overflow: "hidden",
                pointerEvents: "none",
                zIndex: "48",
                contain: "layout paint style",
              }),
              (Tt.style.position = "absolute"),
              (Tt.style.left = `${ee.left - Ae.left}px`),
              (Tt.style.top = `${ee.top - Ae.top}px`),
              qt.appendChild(Tt),
              document.body.appendChild(qt))
            : ((Tt.style.left = `${ee.left}px`),
              (Tt.style.top = `${ee.top}px`),
              document.body.appendChild(Tt)));
        const Qt = L.motion.poseTransition(
            {
              x: Q.x,
              y: Q.y,
              sx: Q.sx,
              sy: Q.sy,
              opacity: 0.72,
            },
            {
              x: 0,
              y: 0,
              sx: 1,
              sy: 1,
              opacity: 0,
            },
            St * 0.85,
            vt,
            tt,
          ),
          Ra = Qt.poses.map((Yt, za) => ({
            transform: `translate3d(${Yt.x.toFixed(2)}px, ${Yt.y.toFixed(2)}px, 0) scale(${Yt.sx.toFixed(4)}, ${Yt.sy.toFixed(4)})`,
            opacity: Yt.opacity,
            offset: Qt.offsets[za],
          }));
        try {
          Ta = L.motion.animate(
            Tt,
            Ra,
            {
              id: "claude-composer-morph-proxy",
              ...Qt.timing,
              fill: "both",
            },
            "composer-shared",
            !0,
          );
        } catch {
          ((qt || Tt).remove(), (Tt = null), (qt = null), (Ta = null));
        }
      }
      k.setAttribute(SHARED_MORPH_ATTR, "active");
      let Ma;
      try {
        Ma = L.motion.animate(
          k,
          yt,
          {
            id: "claude-composer-shared",
            ...Ee.timing,
          },
          "composer-shared",
          !0,
        );
      } catch {
        return (
          k.removeAttribute(SHARED_MORPH_ATTR),
          Ta?.cancel?.(),
          (qt || Tt)?.remove(),
          !1
        );
      }
      const Ea = () => {
          try {
            Ta?.cancel();
          } catch {}
          try {
            (qt || Tt)?.remove();
          } catch {}
        },
        La = {
          target: k,
          proxy: Tt,
          proxyHost: qt,
          animation: Ma,
          proxyAnim: Ta,
          track: Ee,
          toRect: {
            left: ee.left,
            top: ee.top,
            width: ee.width,
            height: ee.height,
          },
          cleanup() {
            try {
              Ma.cancel();
            } catch {}
            (Ea(), k.removeAttribute(SHARED_MORPH_ATTR));
          },
        };
      E.activeMorph = La;
      const sn = () => {
        E.activeMorph === La &&
          ((E.activeMorph = null), Ea(), k.removeAttribute(SHARED_MORPH_ATTR));
      };
      return (Ma.finished?.then?.(sn, sn), !0);
    }
    function he(E, k, oe) {
      const pane = E.pane;
      if (!pane || typeof pane.setAttribute != "function") return;
      const scale = y.read().scale;
      if (!scale || studio.blocked("home") || document.visibilityState !== "visible") {
        se(E);
        return;
      }
      if (
        document.documentElement?.getAttribute("data-claude-cse-motion-policy") ===
        "quiet"
      ) {
        se(E);
        return;
      }
      se(E);
      const Fe = ++E.enterGen;
      E.enterTimer = fe(() => {
        if (Fe === E.enterGen) homeReady(E.pane);
      }, 90);
      Pe(E, k + " waiting", oe);
      // Commit the animation-free phase even when usage is ready in this task.
      if (k !== "boot" && E.hero && A) void A(E.hero).opacity;
    }
    function homeReady(pane) {
      const E = $e.get(pane),
        phase = pane?.getAttribute(CASCADE_ATTR);
      if (!E?.enterTimer || !phase?.includes(" waiting")) return;
      const kind = phase.split(" ")[0],
        generation = E.enterGen,
        scale = y.read().scale;
      T(E.enterTimer);
      if (!scale || studio.blocked("home")) {
        se(E);
        return;
      }
      E.enterTimer = fe(
        () => {
          if (generation === E.enterGen) se(E);
        },
        ({
          boot: 1850,
          first: 1684,
          return: 1517,
          fast: 1295,
        }[kind] ?? 1850) *
          scale +
          100,
      );
      // Measure the resting card before the first keyframe changes its rect.
      const rect = E.hero?.querySelector?.(q)?.getBoundingClientRect?.();
      if (rect?.height && x.innerHeight)
        pane.style.setProperty("--home-rise", Math.max(0, x.innerHeight - rect.top) + "px");
      L.style.attribute(pane, HOME_ENTER_ATTR, kind);
      Pe(E, kind, phase.includes(" morph"));
    }
    function He(E) {
      const pendingMorph = E.pendingMorph;
      if (!pendingMorph) return !1;
      const oe = c?.peekAnchor?.(E.anchorKind, v);
      if (!oe || oe !== pendingMorph || oe.meta?.paneKey !== E.paneKey) return (Oe(E), !1);
      const pe = w(E.pane, E.viewMode === "home");
      if (!pe) return !1;
      const ee = c.rectOf(pe);
      if (
        !ee ||
        !Number.isFinite(ee.width) ||
        !Number.isFinite(ee.height) ||
        ee.width < 40 ||
        ee.height < 24
      ) {
        if (E.pendingTarget !== pe && typeof x.ResizeObserver == "function") {
          (E.pendingObserver?.disconnect(), (E.pendingTarget = pe));
          try {
            ((E.pendingObserver = new x.ResizeObserver(() => {
              !de && E.pendingMorph === pendingMorph && Ye();
            })),
              E.pendingObserver.observe(pe));
          } catch {
            (E.pendingObserver?.disconnect(),
              (E.pendingObserver = null),
              (E.pendingTarget = null));
          }
        }
        return !1;
      }
      Oe(E);
      const Fe = c.consumeAnchor(E.anchorKind, v);
      return !!(Fe && re(E, pe, Fe));
    }
    function De(E) {
      const k = Re(E),
        hero = n(E),
        restart = hero && (hero !== k.hero || k.replay),
        pe = hero ? "home" : w(E, !1) ? "conversation" : k.viewMode;
      k.hero = hero;
      k.replay = false;
      if (pe === "unknown") return;
      const ee = Z(),
        viewMode = k.viewMode;
      if (pe === viewMode) {
        if (restart) {
          ke(k);
          he(k, "return", He(k));
          return;
        }
        He(k);
        return;
      }
      ((k.viewMode = pe),
        Oe(k),
        pe === "conversation" && viewMode === "home" && (k.leftHomeAt = ee));
      const S = c?.peekAnchor?.(k.anchorKind, v),
        W = "home-to-chat";
      if (
        (pe === "conversation" && S?.meta?.direction === W && viewMode !== "unknown"
          ? ((k.pendingMorph = S),
            (k.pendingTimer = fe(
              () => {
                k.pendingMorph === S && i(k);
              },
              Math.max(1, v - (ee - S.at)),
            )))
          : S && i(k),
        pe === "conversation")
      ) {
        (se(k), He(k));
        return;
      }
      const ce = !k.hasBootedHome,
        cold = ce && !coldBooted;
      ((k.hasBootedHome = !0), Te.add(E));
      const shared = He(k);
      if (!shared) ke(k);
      ce
        ? ((coldBooted = !0), he(k, cold ? "boot" : "first", shared || !!k.pendingMorph))
        : viewMode === "conversation"
          ? he(
              k,
              k.leftHomeAt && ee - k.leftHomeAt < 1500 ? "fast" : "return",
              shared || !!k.pendingMorph,
            )
          : he(k, "return", shared);
    }
    function Ze() {
      if (((Qe = 0), de)) return;
      const E = F(),
        k = new Set(E);
      for (const [oe, pe] of [...$e]) k.has(oe) || C(pe);
      for (let index = 0; index < E.length; index++) De(E[index]);
    }
    const Ye = () => {
      !de && !Qe && (Qe = L.schedule(Ze, "read"));
    };
    const Me = (E) => {
        if (E.key === "Escape") {
          const Fe = $e.get(ze(E.target));
          Fe && i(Fe);
          return;
        }
        if (
          E.defaultPrevented ||
          E.key !== "Enter" ||
          E.shiftKey ||
          E.altKey ||
          E.ctrlKey ||
          E.metaKey ||
          isComposing(E)
        )
          return;
        const oe = (
          isElement(E.target) ? E.target : E.target?.parentElement
        )?.closest?.("[data-composer-input]");
        if (!oe) return;
        const pe = oe.closest(q);
        !pe ||
          !O(pe) ||
          !String(
            typeof oe.value == "string" ? oe.value : oe.textContent || "",
          ).trim() ||
          M(pe, "home-to-chat");
      },
      Ne = (E) => {
        const k = isElement(E.target) ? E.target : E.target?.parentElement;
        if (!k || E.defaultPrevented) return;
        const oe = k.closest?.(j);
        if (oe && !oe.disabled && oe.getAttribute("aria-disabled") !== "true") {
          const ee = oe.closest(q);
          if (ee && O(ee)) {
            M(ee, "home-to-chat");
            return;
          }
        }
        const pe = k.closest?.(G);
        if (pe && !pe.disabled) {
          const panes = [...$e.values()];
          const current = panes.find(({ pane }) =>
            pane.matches?.('[data-dockkit-pane-active]:not([data-dockkit-pane-active="false"]),[data-dockkit-active="true"],[data-active="true"],[aria-selected="true"]')
          ) || (panes.length === 1 ? panes[0] : null);
          if (current?.hero) {
            current.replay = true;
            Ye();
          }
        }
      },
      Ue = () => {
        clearInk();
        for (const E of $e.values()) (i(E), ke(E), se(E));
      };
    (R.listen(document, "claude-suite:home-ready", (event) => homeReady(event.detail)),
      R.listen(document, "focusin", (event) => {
        if (event.target?.closest?.('[data-claude-cascade] [class*="_heroWorkspaceRow"]'))
          revealInput($e.get(ze(event.target)));
      }),
      R.listen(
        document,
        "keydown",
        (event) => {
          if (event.key === "Tab" || event.target?.closest?.(q)) {
            const pane = $e.get(ze(event.target));
            revealInput(pane);
          }
          Me(event);
        },
        !0,
      ),
      R.listen(
        document,
        "pointerdown",
        (event) => {
          if (!event.target?.closest?.(q)) return;
          const pane = $e.get(ze(event.target));
          revealInput(pane);
        },
        !0,
      ),
      R.listen(document, "click", Ne, !0),
      R.listen(
        document,
        "input",
        (event) => {
          if (!event.target?.closest?.(q)) return;
          const k = $e.get(ze(event.target));
          if (k?.viewMode === "home") typeInk(event);
          (revealInput(k),
            k?.viewMode === "home" && !k.pendingMorph && i(k));
        },
        !0,
      ));
    R.own(
      studio.subscribe(() => {
        if (studio.blocked("composer") || studio.blocked("home")) clearInk();
        if (studio.blocked()) Ue();
        else
          for (const e of $e.values()) {
            if (studio.disabled("home")) se(e);
            if (studio.disabled("composer")) {
              i(e);
              ke(e);
            }
          }
      }),
    );
    const ut = R.own(y.onReset(Ue)),
      mt = R.own(
        l.subscribe(
          (E) =>
            l.recordClosest(E, OWN_MUTATION_SELECTOR) ||
            l.recordClosest(E, CHAT_FLOW_SELECTOR)
              ? !1
              : l.changesStructure(E, HOME_STRUCTURE + ", " + q + ", " + _),
          Ye,
          MUTATION_CHILD | MUTATION_ATTR,
        ),
      ),
      Ce = () => {
        if (!de) {
          ((de = !0), Qe && (L.cancel(Qe), (Qe = 0)));
          for (const E of [...$e.values()]) C(E);
          (ut(), mt());
        }
      };
    return (
      R.own(Ce),
      Ze(),
      {
        reconcile: Ze,
        recordComposerAnchor: M,
        dispose() {
          R.dispose();
        },
      }
    );
  }
  return {
    installHomeTransitions,
    HOME_ENTER_ATTR,
    SHARED_MORPH_ATTR,
  };
}
