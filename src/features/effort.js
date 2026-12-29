import { paintMatrix, solveMatrixField } from "./effortMatrix.js";
export default function initEffort(
  studio,
  commonModule,
  poseModule,
  cseModule,
  selectorsModule,
) {
  const { MUTATION_ATTR, MUTATION_CHILD } =
      cseModule,
    {
      FORCED_COLORS_QUERY,
      REDUCE_MOTION_QUERY,
    } = commonModule,
    {
      GHOST_ATTR,
      GHOST_SELECTOR,
      MODEL_PICKER,
    } = selectorsModule,
    { samplePoseTrack } = poseModule,
    EFFORT_SLIDER_ATTR = "data-claude-effort-slider",
    EFFORT_NATIVE_HIDDEN_ATTR = "data-claude-effort-native-hidden",
    EFFORT_HOST_ATTR = "data-claude-effort-host",
    modelMenuSelector = `${MODEL_PICKER}, [data-claude-composer-menu="model"]`,
    hiddenSelector = `${GHOST_SELECTOR}, [hidden], [inert], [aria-hidden="true"]`,
    observedAttributes = ["aria-checked", "disabled", "aria-disabled"],
    sliderSelector = `[${EFFORT_SLIDER_ATTR}]`;
  function canClaimAttribute(i, C) {
    const attribute = i.getAttribute(C);
    return attribute === null || attribute === "1";
  }
  function claimAttribute(i, C) {
    return i.hasAttribute(C)
      ? () => {}
      : (i.setAttribute(C, "1"),
        () => {
          i.getAttribute(C) === "1" && i.removeAttribute(C);
        });
  }
  function q(i) {
    return !!(
      i.disabled ||
      i.matches?.(":disabled") ||
      i.getAttribute("aria-disabled") === "true"
    );
  }
  const j = 0.62,
    G = 3,
    o = 1000 / 15,
    y = Object.freeze({
      off: {
        id: "off",
        order: 0,
        tint: "#9b968d",
        rgb: [155, 150, 141],
        lightRgb: [120, 113, 108],
      },
      none: {
        id: "none",
        order: 0,
        tint: "#9b968d",
        rgb: [155, 150, 141],
        lightRgb: [120, 113, 108],
      },
      minimal: {
        id: "minimal",
        order: 1,
        tint: "#a5a6ff",
        rgb: [165, 166, 255],
        lightRgb: [108, 110, 232],
      },
      light: {
        id: "light",
        order: 2,
        tint: "#9d9eff",
        rgb: [157, 158, 255],
        lightRgb: [99, 102, 241],
      },
      low: {
        id: "low",
        order: 3,
        tint: "#8e90ff",
        rgb: [142, 144, 255],
        lightRgb: [92, 95, 238],
      },
      medium: {
        id: "medium",
        order: 4,
        tint: "#6d6eff",
        rgb: [109, 110, 255],
        lightRgb: [79, 70, 229],
      },
      high: {
        id: "high",
        order: 5,
        tint: "#5254ff",
        rgb: [82, 84, 255],
        lightRgb: [67, 56, 202],
      },
      xhigh: {
        id: "xhigh",
        order: 6,
        tint: "#9855ff",
        rgb: [152, 85, 255],
        lightRgb: [124, 58, 237],
      },
      max: {
        id: "max",
        order: 7,
        tint: "#a359ff",
        rgb: [163, 89, 255],
        lightRgb: [124, 58, 237],
      },
      ultra: {
        id: "ultra",
        order: 8,
        tint: "#a855f7",
        rgb: [168, 85, 247],
        lightRgb: [126, 34, 206],
      },
    }),
    x = [
      [
        "xhigh",
        /^(?:extra\s*high|xhigh|extra|超高|超强|極高|极高)(?:\s*(?:effort|thinking|reasoning|推理|思考))?$/i,
      ],
      [
        "ultra",
        /^(?:ultra|ultimate|究极|終極|终极)(?:\s*(?:effort|thinking|reasoning|推理|思考))?$/i,
      ],
      [
        "max",
        /^(?:max|maximum|极限|極限|最大|最高)(?:\s*(?:effort|thinking|reasoning|推理|思考))?$/i,
      ],
      [
        "high",
        /^(?:high|deep|高|深度)(?:\s*(?:effort|thinking|reasoning|推理|思考))?$/i,
      ],
      [
        "medium",
        /^(?:medium|med|normal|balanced|standard|中|中等|均衡|标准|標準)(?:\s*(?:effort|thinking|reasoning|推理|思考))?$/i,
      ],
      [
        "minimal",
        /^(?:minimal|min|极低|極低|最低)(?:\s*(?:effort|thinking|reasoning|推理|思考))?$/i,
      ],
      [
        "light",
        /^(?:light|轻度|輕度|轻量|輕量)(?:\s*(?:effort|thinking|reasoning|推理|思考))?$/i,
      ],
      [
        "low",
        /^(?:low|fast|低|快速)(?:\s*(?:effort|thinking|reasoning|推理|思考))?$/i,
      ],
      [
        "off",
        /^(?:off|none|disabled|关闭|關閉|无|無|不开启|不開啟|オフ)(?:\s*(?:effort|thinking|reasoning|推理|思考))?$/i,
      ],
    ];
  function parseEffortId(i) {
    const C = String(i || "")
      .replace(/\s*[·•]\s*.*$/, "")
      .replace(/\s*[（(][^）)]*[）)]\s*$/, "")
      .replace(/\s+/g, " ")
      .trim();
    if (!C) return "";
    for (const [F, O] of x) if (O.test(C)) return F;
    return "";
  }
  function dampTravel(i, C, F) {
    if (F < 2 || C <= 0) return Math.max(0, Math.min(C || 0, i));
    const O = Math.max(0, Math.min(C, i)),
      n = C / (F - 1),
      w = Math.floor(O / n);
    if (w >= F - 1) return C;
    const M = (O - w * n) / n;
    return (w + M - (j * Math.sin(2 * Math.PI * M)) / (2 * Math.PI)) * n;
  }
  function nearestStepIndex(i, C, F) {
    if (F <= 0) return -1;
    if (F === 1) return 0;
    const O = C <= 0 ? 0 : Math.max(0, Math.min(1, i / C));
    return Math.max(0, Math.min(F - 1, Math.round(O * (F - 1))));
  }
  function resolveEnabledStepIndex(i, C, F = 0) {
    if (!Array.isArray(i) || i.length === 0) return -1;
    const O = Math.max(0, Math.min(i.length - 1, C));
    if (!i[O]?.disabled) return O;
    let n = -1,
      w = 1 / 0;
    for (let index = 0; index < i.length; index++) {
      if (i[index]?.disabled) continue;
      const re = Math.abs(index - O);
      (re < w || (re === w && index === F)) && ((w = re), (n = index));
    }
    return n;
  }
  function stepEnabledIndex(i, C, F) {
    if (!Array.isArray(i) || i.length === 0) return -1;
    if (F === "first") {
      for (let index = 0; index < i.length; index++) if (!i[index]?.disabled) return index;
      return -1;
    }
    if (F === "last") {
      for (let n = i.length - 1; n >= 0; n--) if (!i[n]?.disabled) return n;
      return -1;
    }
    const O = F > 0 ? 1 : -1;
    for (let n = C + O; n >= 0 && n < i.length; n += O)
      if (!i[n]?.disabled) return n;
    return -1;
  }
  function computeEffortTintPercent(i, C) {
    if (i < 2 || C < 0) return 67;
    const F = Math.max(0, Math.min(1, C / (i - 1)));
    return Math.round(F * 100);
  }
  function Ke(i) {
    if (!i) return "";
    const C = [];
    for (const O of i.childNodes)
      if (O.nodeType === 3) {
        const n = O.textContent?.trim();
        n && C.push(n);
      }
    if (C.length) return C.join(" ").trim();
    const F = i.querySelectorAll("span, div, p, strong");
    for (const O of F) {
      if (O.children.length > 0) continue;
      const n = O.textContent?.trim();
      if (n) return n;
    }
    return (i.textContent || "").replace(/\s+/g, " ").trim();
  }
  function Pe(i, C) {
    if (!i) return "";
    const F = i.querySelectorAll("span, div, p");
    for (const O of F) {
      if (O.children.length > 0) continue;
      const n = O.textContent?.trim();
      if (n && n !== C) return n;
    }
    return "";
  }
  function se(i, C) {
    const F = (i.documentElement?.lang || "").toLowerCase();
    return F.startsWith("zh")
      ? !0
      : F.startsWith("en")
        ? !1
        : C.some((O) => /[\u4e00-\u9fff]/.test(O.display || O.desc || ""));
  }
  function detectEffortGroup(i) {
    if (!i || !i.isConnected || i.closest?.(hiddenSelector)) return null;
    const C = Array.from(
      i.querySelectorAll('button[role="menuitemradio"]'),
    ).filter(
      (n) => !n.closest(`[${GHOST_ATTR}]`) && !/model-\d+$/i.test(n.id || ""),
    );
    if (C.length < 2 || C.length > 8) return null;
    const F = new Map();
    for (const n of C) {
      const parentElement = n.parentElement;
      if (!parentElement) continue;
      let M = F.get(parentElement);
      (M || ((M = []), F.set(parentElement, M)),
        M.push({
          btn: n,
          itemNode: n,
        }));
    }
    if (![...F.values()].some((n) => n.length >= 2)) {
      F.clear();
      for (const n of C) {
        const parentElement = n.parentElement,
          M = parentElement?.parentElement;
        if (!M || parentElement === i) continue;
        let re = F.get(M);
        (re || ((re = []), F.set(M, re)),
          re.push({
            btn: n,
            itemNode: parentElement,
          }));
      }
    }
    for (const [n, w] of F) {
      if (w.length < 2 || w.length > 8 || n.closest?.(hiddenSelector)) continue;
      const M = [],
        re = new Set();
      let he = !0;
      for (const { btn: He, itemNode } of w) {
        const Ze = Ke(He),
          Ye = parseEffortId(Ze);
        if (!Ye || re.has(Ye)) {
          he = !1;
          break;
        }
        re.add(Ye);
        const we = y[Ye] || y.medium;
        M.push({
          id: Ye,
          display: Ze,
          desc: Pe(He, Ze),
          tint: we.tint,
          rgb: we.rgb,
          lightRgb: we.lightRgb,
          checked: He.getAttribute("aria-checked") === "true",
          disabled: q(He),
          button: He,
          hideTarget: itemNode || He,
        });
      }
      if (he && M.length >= 2) {
        const He = Math.max(
          0,
          M.findIndex((De) => De.checked),
        );
        return {
          container: n,
          steps: M,
          selectedIdx: He,
        };
      }
    }
    return null;
  }
  function installClaudeEffortSlider(i) {
    const { env: C, cse: F, domBus, media, prefsStore } = i,
      document = C.document,
      re = F.resources.scope(),
      he = new Map();
    let He = 0,
      De = !1;
    const Ze = () => prefsStore.get().effortSlider !== !1,
      Ye = () =>
        studio.blocked("slider") ||
        media.matches(REDUCE_MOTION_QUERY) ||
        media.matches(FORCED_COLORS_QUERY) ||
        !F.motion.allowDecoration();
    function we(k) {
      const oe = he.get(k);
      oe && (he.delete(k), oe.destroy());
    }
    function Me() {
      for (const k of [...he.keys()]) we(k);
    }
    // A native radio click also dismisses the picker. Resolve only the session
    // owning this exact menu, never the globally active or most recent session.
    function selectionFor(panel, step) {
      if (!panel.id || !i.host?.get) return null;
      try {
        const trigger = Array.from(document.querySelectorAll('button[aria-controls]'))
          .find(el => el.getAttribute("aria-controls") === panel.id);
        const attribute = trigger?.closest("[data-conversation-session]")?.getAttribute("data-conversation-session");
        if (!attribute || trigger.disabled) return null;
        const sessions = i.host.get("sessions");
        const address = sessions.subagentAddress(attribute);
        if (address !== undefined && address?.mode !== "continuable") return null;
        const dir = i.host.get("modelDirectories").directoryFor(attribute);
        const state = dir.store.getSnapshot();
        if (!state.current || state.pending || typeof dir.select !== "function") return null;
        const {provider, model} = state.current;
        const spec = state.groups.find(group => group.id === provider)?.models.find(item => item.id === model);
        const levels = spec?.reasoning?.efforts.filter(level =>
          level.name === step.display || level.id === step.id);
        if (levels?.length !== 1) return null;
        return () => dir.select({provider, model, reasoningEffort: levels[0].id});
      } catch { return null; }
    }
    function Ne(k, oe, pe) {
      const { container, steps } = oe,
        length = steps.length,
        S = Math.max(1, length - 1),
        W = se(document, steps),
        ce = !!(document.activeElement && container.contains?.(document.activeElement)),
        Ae = document.createElement("div");
      ((Ae.className = "claude-effort-card"),
        Ae.setAttribute(EFFORT_SLIDER_ATTR, "1"));
      const Ge = document.createElement("div");
      Ge.className = "claude-effort-head";
      const labelSpan = document.createElement("span");
      ((labelSpan.className = "claude-effort-title"),
        (labelSpan.textContent = W ? "推理强度" : "Reasoning effort"));
      const Q = document.createElement("span");
      Q.className = "claude-effort-value-slot";
      const be = document.createElement("span");
      be.className = "claude-effort-value";
      const We = document.createElement("span");
      ((We.className = "claude-effort-value-preview"),
        We.setAttribute("aria-hidden", "true"),
        Q.append(be, We),
        Ge.append(labelSpan, Q));
      const st = document.createElement("div");
      st.className = "claude-effort-ends";
      const vt = document.createElement("span");
      vt.textContent = W ? "更快" : "Faster";
      const _t = document.createElement("span");
      ((_t.textContent = W ? "更深" : "Smarter"), st.append(vt, _t));
      const Be = document.createElement("div");
      ((Be.className = "claude-effort-track"),
        Be.setAttribute("role", "slider"),
        Be.setAttribute("tabindex", "0"),
        Be.setAttribute("aria-label", labelSpan.textContent),
        Be.setAttribute("aria-valuemin", "0"),
        Be.setAttribute("aria-valuemax", String(S)));
      const St = document.createElement("div");
      St.className = "claude-effort-groove";
      const Mt = document.createElement("div");
      Mt.className = "claude-effort-fill";
      const canvas = document.createElement("canvas");
      ((canvas.className = "claude-effort-matrix"),
        canvas.setAttribute("aria-hidden", "true"));
      const Ee = document.createElement("div");
      Ee.className = "claude-effort-ticks";
      const yt = steps.map((_e, it) => {
          const Ct = document.createElement("span");
          return (
            (Ct.className = "claude-effort-tick"),
            (Ct.style.left = `calc(8px + ${(it / S).toFixed(4)} * (100% - 16px))`),
            Ct.setAttribute("data-tick-idx", String(it)),
            Ct.setAttribute("title", _e.display),
            Ee.appendChild(Ct),
            Ct
          );
        }),
        Tt = document.createElement("div");
      ((Tt.className = "claude-effort-knob"),
        St.append(Mt, canvas, Ee),
        Be.append(St, Tt));
      const qt = document.createElement("div");
      ((qt.className = "claude-effort-desc"), Ae.append(Ge, st, Be, qt));
      const status = document.createElement("span");
      status.className = "claude-effort-status";
      status.setAttribute("role","status");
      Ge.insertBefore(status,Q);
      let saving = false, disposed = false;
      const Ta = claimAttribute(container, EFFORT_HOST_ATTR),
        Ma = steps[0].hideTarget || steps[0].button;
      if ((container.insertBefore(Ae, Ma), ce))
        try {
          Be.focus?.({
            preventScroll: !0,
          });
        } catch {}
      const Ea = new Map(),
        La = new Set(),
        sn =
          typeof C.MutationObserver == "function"
            ? new C.MutationObserver(() => Wa(detectEffortGroup(k)))
            : null,
        Qt = () => {
          if (Be.isConnected)
            try {
              Be.focus?.({
                preventScroll: !0,
              });
            } catch {}
        },
        Ra = (_e) => {
          const it = new Set(_e.map((ft) => ft.hideTarget));
          for (const [ft, Wt] of Ea) it.has(ft) || (Wt(), Ea.delete(ft));
          for (const ft of it)
            Ea.has(ft) || Ea.set(ft, claimAttribute(ft, EFFORT_NATIVE_HIDDEN_ATTR));
          if (_e.length === La.size && _e.every((ft) => La.has(ft.button)))
            return;
          const Ct = new Set(_e.map((ft) => ft.button));
          sn?.disconnect();
          for (const ft of La)
            Ct.has(ft) || (ft.removeEventListener("focus", Qt), La.delete(ft));
          for (const ft of Ct)
            (La.has(ft) || (ft.addEventListener("focus", Qt), La.add(ft)),
              sn?.observe(ft, {
                attributeFilter: observedAttributes,
              }));
        };
      let selectedIdx = oe.selectedIdx,
        za = oe.selectedIdx,
        Na = null,
        Pt = selectedIdx / S,
        sa = 0,
        matrixTimer = 0,
        Ua = C.performance ? C.performance.now() : Date.now(),
        pn = -1 / 0;
      const P = {
        field: null,
      };
      let ve = null,
        Je = null,
        je = null,
        wt = null,
        dt = null,
        aa = 0,
        fa = 0,
        kt = !1,
        ha = 0,
        Xt = null,
        xa = 0,
        va = 1,
        Ja = 0,
        xn = 0,
        Cn = 0,
        Da = null,
        Oa = !1,
        kn = 0,
        Tn = null,
        Vt = 0,
        stretch = 0,
        relaxTimer = 0,
        elastic = null,
        At = steps;
      const ia = () => (C.performance ? C.performance.now() : Date.now()),
        rn = () => At.some((_e) => !_e.disabled),
        ja = () =>
          Ye()
            ? 0
            : i.cssCompute
              ? i.cssCompute.motionScale({
                  respectForcedColors: !0,
                  fallback: 1,
                })
              : 1,
        dn = () => (xa > 0 ? xa : (ha > 0 || (ha = Be.clientWidth || 0), ha)),
        Se = () => {
          const _e = !rn();
          (Be.classList.toggle("is-disabled", _e),
            _e
              ? Be.setAttribute("aria-disabled", "true")
              : Be.removeAttribute("aria-disabled"));
          for (let index = 0; index < yt.length; index++) {
            const Ct = !!At[index]?.disabled;
            (yt[index].classList.toggle("is-disabled", Ct),
              Ct
                ? yt[index].setAttribute("aria-disabled", "true")
                : yt[index].removeAttribute("aria-disabled"));
          }
        },
        ct = () => {
          if (matrixTimer) C.clearTimeout(matrixTimer);
          if (sa) F.cancel(sa);
          matrixTimer = sa = 0;
        },
        bt = (_e) => {
          if (je && dt) {
            const it = samplePoseTrack(dt, je);
            if (it?.pose && Number.isFinite(it.pose.x)) {
              const Ct = aa + it.pose.x;
              return {
                x: _e > 0 ? Math.max(0, Math.min(_e, Ct)) : Ct,
                velocity:
                  it.velocity && Number.isFinite(it.velocity.x)
                    ? it.velocity.x
                    : null,
                running: !0,
              };
            }
          }
          return {
            x: fa,
            velocity: null,
            running: !1,
          };
        },
        gt = (_e = !1) => {
          if (_e && je && dt) {
            const it = dn(),
              Ct = it > 16 ? it - 16 : 0;
            fa = bt(Ct).x;
          }
          elastic?.cancel();
          elastic = null;
          if (je) {
            try {
              je.cancel();
            } catch {}
            je = null;
          }
          if (wt) {
            try {
              wt.cancel();
            } catch {}
            wt = null;
          }
          ((dt = null),
            Be.removeAttribute("data-waapi-snap"),
            Tt.removeAttribute("data-waapi-snap"));
        },
        qe = () => {
          if (ve) {
            try {
              ve.cancel();
            } catch {}
            ve = null;
          }
          if (Je) {
            try {
              Je.cancel();
            } catch {}
            Je = null;
          }
          We.textContent = "";
        },
        Rt = () => F.paused?.() || document.visibilityState === "hidden",
        rt = (_e = !1) => {
          const it = At[selectedIdx] || At[0];
          if (!(selectedIdx === At.length - 1)) {
            ct();
            return;
          }
          const ft = ia();
          (_e && (Ua = ft), (pn = ft));
          const Wt = Ye() || Rt();
          (paintMatrix(canvas, it, !0, Ua, P, C, Wt),
            !Wt && !sa && !matrixTimer && typeof C.requestAnimationFrame == "function"
              ? nextMatrix(ft)
              : Wt && ct());
        },
        It = (_e, it = !1, Ct = null) => {
          const ft = dn(),
            Wt = ft > 16 ? ft - 16 : 0,
            ea = Wt > 0 ? _e * Wt : 0,
            Ca = bt(Wt),
            running = Ca.running,
            wa = Ca.x,
            Zt = Number.isFinite(Ct) ? Ct : Ca.velocity;
          if (!Oa || je || wt || elastic) gt(!1);
          (Wt > 0
              ? ((Tt.style.left = ""),
                Tt.style.setProperty(
                  "--claude-effort-knob-x",
                  `${ea.toFixed(2)}px`,
                ))
              : (Tt.style.setProperty("--claude-effort-knob-x", "0px"),
                (Tt.style.left = `calc(${_e.toFixed(4)} * (100% - 16px))`)));
          const ga = Oa ? 0 : ja(),
            la = wa - ea,
            tn =
              Math.abs(la) >= 0.75 ||
              (Number.isFinite(Zt) && Math.abs(Zt) > 0.08);
          if (
            !it &&
            !Oa &&
            Wt > 0 &&
            ga > 0 &&
            tn &&
            typeof Tt.animate == "function" &&
            F.motion.allowDecoration()
          ) {
            const gn = studio.snapMs(la, Wt) * ga,
              Ya = Number.isFinite(Zt) && la * Zt > 0,
              On =
                running && !Ya && F.motion.retargetDuration
                  ? F.motion.retargetDuration(gn, la, Math.max(1, Wt), !0)
                  : gn,
              Bn = Math.max(
                165 * ga,
                Math.min(245 * ga, Ya ? Math.max(gn, 150 * ga) : On),
              ),
              Ln = Number.isFinite(Zt)
                ? {
                    x: Math.max(-2.2, Math.min(2.2, Zt)),
                  }
                : null,
              Jt = studio.snapTrack(F.motion, la, Bn, Ln),
              ts = Jt.poses.map((Xa, Xe) => ({
                translate: `${Math.max(0, Math.min(Wt, ea + Xa.x)).toFixed(2)}px 0px`,
                offset: Jt.offsets[Xe],
              }));
            (Be.setAttribute("data-waapi-snap", "1"),
              Tt.setAttribute("data-waapi-snap", "1"));
            try {
              const Xa = F.motion.animate(
                Tt,
                ts,
                {
                  id: "claude-effort-knob-snap",
                  ...Jt.timing,
                },
                "effort-knob",
                !0,
              );
              if (
                ((je = Xa),
                (dt = Jt),
                (aa = ea),
                typeof Mt.animate == "function" && F.motion.allowDecoration())
              ) {
                const ot = Jt.poses.map((ta, Ft) => ({
                  transform: `translateX(calc(${(8 + Math.max(0, Math.min(Wt, ea + ta.x))).toFixed(2)}px - 100%))`,
                  offset: Jt.offsets[Ft],
                }));
                try {
                  const ta = F.motion.animate(
                    Mt,
                    ot,
                    {
                      id: "claude-effort-fill-snap",
                      ...Jt.timing,
                    },
                    "effort-knob",
                    !0,
                  );
                  wt = ta;
                  const Ft = () => {
                    wt === ta && (wt = null);
                  };
                  ta.finished?.then?.(Ft, Ft);
                } catch {
                  wt = null;
                }
              }
              const Xe = () => {
                if (je === Xa) {
                  if (((je = null), (dt = null), wt)) {
                    try {
                      wt.cancel();
                    } catch {}
                    wt = null;
                  }
                  (Be.removeAttribute("data-waapi-snap"),
                    Tt.removeAttribute("data-waapi-snap"));
                }
              };
              Xa.finished?.then?.(Xe, Xe);
            } catch {
              (Be.removeAttribute("data-waapi-snap"),
                Tt.removeAttribute("data-waapi-snap"));
            }
          } else
            it &&
              (Be.setAttribute("data-waapi-snap", "1"),
              Tt.setAttribute("data-waapi-snap", "1"),
              F.schedule(() => {
                !je &&
                  Tt.isConnected &&
                  (Be.removeAttribute("data-waapi-snap"),
                  Tt.removeAttribute("data-waapi-snap"));
              }, "mixed"));
          fa = ea;
        },
        Dt = (_e, it, Ct) => {
          const ft = be.textContent || "";
          if (ft === Ct) return;
          let Wt = 1,
            ea = !1;
          if (ve) {
            const ra = ve.effect?.getComputedTiming?.()?.progress;
            Number.isFinite(ra) &&
              ra < 0.98 &&
              ((Wt = Math.max(0.18, ra)), (ea = !0));
          }
          qe();
          const Ca = ja();
          if (
            Ca > 0 &&
            kt &&
            _e !== it &&
            typeof be.animate == "function" &&
            F.motion.allowDecoration()
          ) {
            const ra = it > _e ? 1 : -1,
              wa =
                (ea
                  ? Math.max(95, Math.round(140 * Math.max(0.68, Wt)))
                  : 165) * Ca,
              Zt = "cubic-bezier(.22, 1, .36, 1)";
            ((We.textContent = ft), (be.textContent = Ct));
            try {
              ((ve = F.motion.animate(
                be,
                [
                  {
                    opacity: 0,
                    transform: `translate3d(0, ${ra * 4}px, 0)`,
                  },
                  {
                    opacity: 1,
                    transform: "translate3d(0, 0, 0)",
                  },
                ],
                {
                  id: "claude-effort-val-in",
                  duration: wa,
                  easing: Zt,
                },
                "effort-value",
                !0,
              )),
                (Je = F.motion.animate(
                  We,
                  [
                    {
                      opacity: Wt,
                      transform: "translate3d(0, 0, 0)",
                    },
                    {
                      opacity: 0,
                      transform: `translate3d(0, ${-ra * 4}px, 0)`,
                    },
                  ],
                  {
                    id: "claude-effort-val-out",
                    duration: wa,
                    easing: Zt,
                  },
                  "effort-value",
                  !0,
                )));
              const ga = ve,
                la = Je,
                tn = () => {
                  Je === la && ((Je = null), (We.textContent = ""));
                },
                cn = () => {
                  ve === ga && (ve = null);
                };
              (ga.finished?.then?.(cn, cn), la.finished?.then?.(tn, tn));
            } catch {
              (qe(), (be.textContent = Ct));
            }
          } else be.textContent = Ct;
        },
        nextMatrix = (time) => {
          const wait = pn + o - time;
          if (wait > 11 && C.setTimeout && C.clearTimeout) {
            matrixTimer = C.setTimeout(() => {
              matrixTimer = 0;
              if (!De && !Rt() && Ae.isConnected) sa = F.schedule(Ot, "mixed");
            }, wait - 5);
          } else sa = F.schedule(Ot, "mixed");
        },
        Ot = () => {
          sa = 0;
          if (De || !Ae.isConnected || Rt()) return;
          const _e = At[selectedIdx] || At[0],
            it = selectedIdx === At.length - 1,
            Ct = Ye(),
            ft = ia();
          if (!it || Ct) {
            paintMatrix(canvas, _e, it, Ua, P, C, !0);
            return;
          }
          if (ft - pn + 0.25 >= o) {
            pn = ft - pn >= 2 * o ? ft : pn + o;
            paintMatrix(canvas, _e, true, Ua, P, C, false);
          }
          nextMatrix(ft);
        },
        Kt = (_e, it, Ct = !1, ft = null) => {
          const Wt = selectedIdx,
            ea = Wt === At.length - 1;
          ((Pt = Math.max(0, Math.min(1, _e))),
            (selectedIdx = Math.max(0, Math.min(At.length - 1, it))));
          const Ca = At[selectedIdx] || At[0],
            ra = selectedIdx === At.length - 1,
            wa = Ct || !kt || selectedIdx !== Wt;
          if (
            (Mt.style.setProperty("--claude-effort-progress", Pt.toFixed(6)),
            It(Pt, !kt, ft),
            wa)
          ) {
            const Zt = computeEffortTintPercent(At.length, selectedIdx);
            (Ae.style.setProperty("--claude-effort-pct", `${Zt}%`),
              Ae.style.setProperty("--claude-effort-step-tint", Ca.tint),
              ra
                ? Ae.setAttribute("data-effort-apex", "1")
                : Ae.removeAttribute("data-effort-apex"),
              Dt(Wt, selectedIdx, Ca.display),
              Be.setAttribute("aria-valuenow", String(selectedIdx)),
              Be.setAttribute("aria-valuetext", Ca.display),
              Ca.desc
                ? ((qt.textContent = Ca.desc), (qt.hidden = !1))
                : ((qt.textContent = ""), (qt.hidden = !0)));
            for (let index = 0; index < yt.length; index++)
              {
              yt[index].classList.toggle("is-reached", index <= selectedIdx);
              yt[index].classList.toggle("is-current", index === selectedIdx);
            }
            ra ? rt(!ea) : (ct(), paintMatrix(canvas, Ca, !1, Ua, P, C, !0));
          }
          kt = !0;
        },
        $t = (_e = !1, it = null) => {
          const Ct = Na ?? za,
            ft = Ct / S;
          (!kt || _e || Ct !== selectedIdx || ft !== Pt) && Kt(ft, Ct, _e, it);
        },
        Fa = (_e, it = null) => {
          ((Na = _e === za ? null : _e), $t(!1, it));
        },
        applyStep = async () => {
          status.textContent = "";
          if (Na === null || saving || !Ze()) return;
          const apply = selectionFor(k, At[Na]);
          if (!apply) {
            status.textContent = W ? "回车确认" : "Enter to apply";
            return;
          }
          saving = true;
          Be.setAttribute("aria-busy", "true");
          let ok = false;
          try { ok = (await apply())?.ok === true; }
          catch {} finally { saving = false; }
          if (disposed || !Ae.isConnected) return;
          Be.removeAttribute("aria-busy");
          if (!ok) {
            Na = null;
            status.textContent = W ? "未保存" : "Not saved";
          }
          Wa(detectEffortGroup(k));
          if (!ok) $t();
        },
        Bt = () => {
          if (saving) return;
          if (Na === null || Da !== null || !Ze()) return;
          if (!Wa(detectEffortGroup(k))) {
            Na = null;
            return;
          }
          if (Na === null) return;
          const { button } = At[Na];
          Na = null;
          try {
            button.click();
          } catch {}
          Wa(detectEffortGroup(k));
        },
        oa = (_e, it) => {
          const Ct = Xt || Be.getBoundingClientRect(),
            ft = xa > 0 ? xa : Be.clientWidth || Ct.width || 1,
            Wt = Xt ? va : ft > 0 && Ct.width > 0 ? Ct.width / ft : 1,
            ea = Math.max(1, ft - 16),
            Ca = (_e - Ct.left) / (Wt || 1),
            ra = Math.max(0, Math.min(ea, Ca - 8)),
            wa = nearestStepIndex(ra, ea, At.length),
            Zt = resolveEnabledStepIndex(At, wa, Na ?? za);
          return Zt < 0
            ? {
                prog: za / S,
                nearest: za,
              }
            : {
                prog:
                  (At[wa]?.disabled
                    ? (Zt / S) * ea
                    : it
                      ? dampTravel(ra, ea, At.length)
                      : ra) / ea,
                nearest: Zt,
              };
        },
        relax = () => {
          relaxTimer = 0;
          if (!Oa || De) return;
          const left = 52 - (ia() - Cn);
          if (left > 1) {
            relaxTimer = C.setTimeout(relax, Math.ceil(left));
            return;
          }
          Ja = stretch = 0;
          Tt.style.removeProperty("--cs-stretch");
        },
        clearStretch = () => {
          if (relaxTimer) C.clearTimeout(relaxTimer);
          relaxTimer = stretch = Ja = 0;
          Tt.style.removeProperty("--cs-stretch");
        },
        ca = () => {
          Vt = 0;
          if (!Oa || Tn === null) return;
          const x = Tn, time = ia(), dtMs = time - Cn;
          Tn = null;
          if (dtMs > 0 && dtMs < 120) {
            const speed = (x - xn) / (va || 1) / dtMs;
            // Smooth by elapsed time so a 120 Hz drag feels like a 60 Hz drag.
            const alpha = 1 - Math.exp(-dtMs / (speed * Ja < 0 ? 8 : 18));
            Ja += (Math.max(-3, Math.min(3, speed)) - Ja) * alpha;
          } else if (dtMs >= 120) Ja = 0;
          xn = x;
          Cn = time;
          if (!Ye()) {
            const next = Math.round(Math.min(.14, Math.abs(Ja) * .065 * studio.force()) * 1000) / 1000;
            if (next !== stretch) Tt.style.setProperty("--cs-stretch", String(next));
            stretch = next;
            if (stretch && !relaxTimer) relaxTimer = C.setTimeout(relax, 52);
          } else if (stretch) clearStretch();
          const { prog, nearest } = oa(x, true);
          if (nearest !== selectedIdx || Math.abs(prog - Pt) > 0.00001) Kt(prog, nearest);
        },
        bn = () => {
          const _e = Da;
          clearStretch();
          ((Da = null),
            Vt && F.cancel(Vt),
            (Vt = 0),
            (Tn = null),
            (Oa = !1),
            (Xt = null),
            (xa = 0),
            (va = 1),
            (Ja = 0),
            Be.classList.remove("is-dragging"),
            Tt.removeAttribute("data-dragging"),
            _e !== null &&
              Be.hasPointerCapture?.(_e) &&
              Be.releasePointerCapture(_e));
        },
        un = (_e) => {
          if (_e.button !== 0 || _e.isPrimary === false || Da !== null || saving || !rn())
            return;
          _e.stopPropagation();
          try {
            Be.focus?.({
              preventScroll: !0,
            });
          } catch {}
          ((Da = _e.pointerId),
            (kn = _e.clientX),
            (xn = _e.clientX),
            (Cn = ia()),
            (Ja = 0),
            (Xt = F.geometry?.rect
              ? F.geometry.rect(Be)
              : Be.getBoundingClientRect()),
            (xa = Be.clientWidth || Xt.width || 0),
            (ha = xa || ha),
            (va = xa > 0 && Xt.width > 0 ? Xt.width / xa : 1));
          try {
            Be.setPointerCapture(_e.pointerId);
          } catch {
            bn();
            return;
          }
        },
        hn = (_e) => {
          Da === _e.pointerId &&
            (!Oa &&
              Math.abs(_e.clientX - kn) >= G &&
              ((Oa = !0),
              gt(!0),
              Be.classList.add("is-dragging"),
              Tt.setAttribute("data-dragging", "1")),
            Oa &&
              ((Tn = _e.clientX),
              Vt || (Vt = F.schedule(ca, "mixed")) || ca()));
        },
        Aa = (_e) => {
          if (Da !== _e.pointerId) return;
          const it = _e.type === "pointerup" && rn();
          // Consume a coalesced final move before releasing pointer capture.
          if (it && Oa && (Tn !== null || _e.clientX !== xn)) {
            if (Vt) F.cancel(Vt);
            Tn = _e.clientX;
            ca();
          }
          const Ct = it ? oa(_e.clientX, !1).nearest : null,
            ft = it ? Ja * Math.exp(-Math.max(0, ia() - Cn - 12) / 24) : 0,
            heldStretch = stretch,
            drag = Oa;
          bn();
          if (Ct === null) {
            $t();
            return;
          }
          Fa(Ct, ft);
          if (drag && ja() > 0 && F.motion.allowDecoration())
            try {
              elastic = F.motion.animate(
                Tt,
                studio.land(ft, heldStretch),
                {
                  id: "cs-effort-land",
                  duration: studio.landMs * ja(),
                  easing: "ease-out",
                },
                "effort-knob",
                true,
              );
            } catch {}
          applyStep();
        },
        es = (_e) => {
          _e.key !== "Escape" ||
            _e.isComposing ||
            ((Na = null), Da !== null && bn(), $t());
        },
        Mn = (event) => {
          if (event.isComposing || event.altKey || event.ctrlKey || event.metaKey) return;
          if (event.key === "Enter" || event.key === " ") {
            (event.preventDefault(), event.stopPropagation(), Bt());
            return;
          }
          let it;
          if (event.key === "ArrowRight" || event.key === "ArrowUp") it = 1;
          else if (event.key === "ArrowLeft" || event.key === "ArrowDown") it = -1;
          else if (event.key === "Home") it = "first";
          else if (event.key === "End") it = "last";
          else return;
          if ((event.preventDefault(), event.stopPropagation(), Da !== null)) return;
          const Ct = stepEnabledIndex(At, selectedIdx, it);
          if (Ct >= 0 && !saving) { Fa(Ct); applyStep(); }
        },
        _n = (_e) => {
          if ((_e.stopPropagation(), _e.detail > 0 || Da !== null)) return;
          const it = Number(_e.currentTarget.getAttribute("data-tick-idx"));
          if (At[it] && !At[it].disabled && !saving) { Fa(it); applyStep(); }
        },
        Ut = (_e) => {
          _e.button !== 0 ||
            _e.isPrimary === !1 ||
            Ae.contains(_e.target) ||
            Bt();
        },
        Hn = (_e) => {
          _e.relatedTarget?.nodeType && !k.contains(_e.relatedTarget) && Bt();
        },
        Ka = (_e) => _e.stopPropagation(),
        Ga = (event) => {
          (event.stopPropagation(), event.target !== Be && event.preventDefault?.());
          try {
            Be.focus?.({
              preventScroll: !0,
            });
          } catch {}
        },
        Va = () => {
          selectedIdx === At.length - 1 && !sa && !matrixTimer && rt(!1);
        },
        cancelDrag = () => {
          if (Da !== null) {
            bn();
            $t();
          }
        },
        $a = () => {
          Rt() ? (Da !== null && (bn(), $t()), ct(), gt(), qe()) : Va();
        },
        ya = () => {
          if (Ye()) {
            (ct(), gt(), qe(), clearStretch());
            const _e = At[selectedIdx] || At[0];
            selectedIdx === At.length - 1 && paintMatrix(canvas, _e, !0, Ua, P, C, !0);
          } else Va();
        },
        offSlider = studio.subscribe(ya),
        Vn = media.subscribe(REDUCE_MOTION_QUERY, ya),
        pa = media.subscribe(FORCED_COLORS_QUERY, ya),
        Ia =
          i.spatial?.onSettle?.(() => {
            ((ha = 0), gt(), qe(), (Rt() || Ye()) && ct());
          }) || null;
      (Ae.addEventListener("click", Ka),
        Ae.addEventListener("mousedown", Ga),
        Ae.addEventListener("pointerdown", Ga),
        Ae.addEventListener("pointerenter", Va),
        k.addEventListener("focusout", Hn, !0),
        k.addEventListener("keydown", es, !0),
        document.addEventListener?.("pointerdown", Ut, !0),
        C.addEventListener("blur", cancelDrag),
        C.addEventListener("focus", Va),
        document.addEventListener?.("visibilitychange", $a),
        Be.addEventListener("pointerdown", un),
        Be.addEventListener("pointermove", hn),
        Be.addEventListener("pointerup", Aa),
        Be.addEventListener("pointercancel", Aa),
        Be.addEventListener("lostpointercapture", Aa),
        Be.addEventListener("keydown", Mn));
      for (const _e of yt) _e.addEventListener("click", _n);
      const en =
        typeof C.ResizeObserver == "function"
          ? new C.ResizeObserver(() => {
              if (!Ae.isConnected) return;
              ha = Be.clientWidth || 0;
              P.width = canvas.clientWidth || 228;
              if (Da !== null) {
                Xt = Be.getBoundingClientRect();
                xa = ha || Xt.width || 0;
                va = xa && Xt.width ? Xt.width / xa : 1;
              }
              It(Pt, !0);
              const _e = At[selectedIdx] || At[0];
              selectedIdx === At.length - 1 && paintMatrix(canvas, _e, !0, Ua, P, C, Ye() || Rt());
            })
          : null;
      en?.observe(Be);
      function Wa(_e) {
        if (
          !Ae.isConnected ||
          Ae.parentElement !== container ||
          _e?.container !== container ||
          Ue(_e) !== pe ||
          !ut(_e)
        )
          return (Ce(), !1);
        const it = At[selectedIdx],
          Ct = za !== _e.selectedIdx;
        if (
          ((At = _e.steps),
          Ra(At),
          Se(),
          (za = _e.selectedIdx),
          !saving && (Ct || (Na !== null && (At[Na].disabled || Na === za))) && (Na = null),
          Da !== null)
        )
          if (Ct || !rn() || At[selectedIdx]?.disabled) bn();
          else return !0;
        const ft = At[Na ?? za];
        return ($t(it.display !== ft.display || it.desc !== ft.desc), !0);
      }
      Wa(oe);
      const ma = {
        root: Ae,
        panel: k,
        signature: pe,
        sync: Wa,
        destroy() {
          disposed = true;
          (ct(),
            gt(),
            qe(),
            bn(),
            offSlider(),
            Vn(),
            pa(),
            Ia?.(),
            sn?.disconnect(),
            en?.disconnect(),
            Ae.removeEventListener("click", Ka),
            Ae.removeEventListener("mousedown", Ga),
            Ae.removeEventListener("pointerdown", Ga),
            Ae.removeEventListener("pointerenter", Va),
            k.removeEventListener("focusout", Hn, !0),
            k.removeEventListener("keydown", es, !0),
            document.removeEventListener?.("pointerdown", Ut, !0),
            C.removeEventListener("blur", cancelDrag),
            C.removeEventListener("focus", Va),
            document.removeEventListener?.("visibilitychange", $a),
            Be.removeEventListener("pointerdown", un),
            Be.removeEventListener("pointermove", hn),
            Be.removeEventListener("pointerup", Aa),
            Be.removeEventListener("pointercancel", Aa),
            Be.removeEventListener("lostpointercapture", Aa),
            Be.removeEventListener("keydown", Mn));
          for (const _e of yt) _e.removeEventListener("click", _n);
          for (const _e of La) _e.removeEventListener("focus", Qt);
          for (const _e of Ea.values()) _e();
          (Ta(), Ae.remove());
        },
      };
      he.set(container, ma);
    }
    const Ue = (k) => k.steps.map((oe) => oe.id).join("|"),
      ut = (k) =>
        canClaimAttribute(k.container, EFFORT_HOST_ATTR) &&
        k.steps.every((oe) => canClaimAttribute(oe.hideTarget, EFFORT_NATIVE_HIDDEN_ATTR));
    function mt() {
      if (((He = 0), De)) return;
      if (!Ze()) {
        Me();
        return;
      }
      const k = new Set(),
        oe = new Set();
      if (typeof document?.querySelectorAll == "function")
        for (const pe of document.querySelectorAll(modelMenuSelector)) oe.add(pe);
      for (const pe of oe) {
        const ee = detectEffortGroup(pe);
        if (
          !ee ||
          k.has(ee.container) ||
          !ut(ee) ||
          ee.container.closest(modelMenuSelector) !== pe
        )
          continue;
        k.add(ee.container);
        const Fe = he.get(ee.container),
          tt = Ue(ee);
        Fe?.root.parentElement === ee.container &&
        Fe.panel === pe &&
        Fe.signature === tt
          ? Fe.sync(ee)
          : (Fe && we(ee.container), Ne(pe, ee, tt));
      }
      for (const pe of [...he.keys()])
        (!k.has(pe) || !pe.isConnected) && we(pe);
    }
    function Ce() {
      De || He || (He = F.schedule(mt));
    }
    const E = `${modelMenuSelector}, button[role="menuitemradio"]`;
    return (
      re.own(
        domBus.subscribe(
          (k) =>
            domBus.recordClosest(k, sliderSelector)
              ? !1
              : domBus.recordClosest(k, "[data-chat-flow-kind]") &&
                  !domBus.recordClosest(k, modelMenuSelector)
                ? !1
                : k.type === "attributes"
                  ? (k.attributeName === "hidden" ||
                      k.attributeName === "aria-hidden" ||
                      k.attributeName === "data-csu-closing") &&
                    !!domBus.recordClosest(k, modelMenuSelector)
                  : domBus.changesStructure(k, E),
          Ce,
          MUTATION_CHILD | MUTATION_ATTR,
        ),
      ),
      re.own(prefsStore.subscribe(Ce)),
      mt(),
      () => {
        ((De = !0), He && (F.cancel(He), (He = 0)), Me(), re.dispose());
      }
    );
  }
  return {
    parseEffortId,
    dampTravel,
    nearestStepIndex,
    resolveEnabledStepIndex,
    stepEnabledIndex,
    computeEffortTintPercent,
    solveMatrixField,
    detectEffortGroup,
    installClaudeEffortSlider,
    EFFORT_SLIDER_ATTR,
    EFFORT_NATIVE_HIDDEN_ATTR,
    EFFORT_HOST_ATTR,
  };
}
