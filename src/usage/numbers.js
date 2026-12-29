export default function initNumbers(studio, poseModule) {
  // The existing motion budget controls the reels alongside the calendar's animations.
  function createUsageNumberRoll(
    motion,
    scale,
    cse = null,
    studio = null,
    tracks = null,
  ) {
    const values = new WeakMap(),
      pool = new WeakMap(),
      stamps = new WeakMap();
    const cadence = new WeakMap();
    const active = new Map(),
      queued = new Map();
    let frame = 0,
      wake = 0;
    const now = () =>
      typeof performance === "undefined" ? Date.now() : performance.now();
    function halt(el, plain = true) {
      const run = active.get(el);
      if (!run) return;
      active.delete(el);
      if (run.widthTask) cse.cancel(run.widthTask);
      for (const a of run.animations)
        try {
          a.cancel();
        } catch {}
      if (plain) {
        el.classList.remove("is-rolling");
        el.textContent = values.get(el)?.text ?? "";
      }
    }
    const parts = (t) => t.match(/[0-9]|[^0-9]+/g) || [];
    // Match units from the right, then decimal places within each unit.
    // In "4分9秒" -> "4分10秒" the minutes must never become the seconds.
    function clockPlaces(tokens) {
      const places = new Map();
      let unit = 0, place = 0;
      for (let i = tokens.length - 1; i >= 0; i--) {
        if (/^[0-9]$/.test(tokens[i])) places.set(unit + "/" + place++, i);
        else if (place) { unit++; place = 0; }
      }
      return places;
    }
    function measure({ el, num, text, index, visible, kind, merged = 0 }) {
      const prior = values.get(el),
        run = active.get(el);
      let profile = studio?.roll?.(kind) || {
        duration: 560,
        lag: 48,
        gate: 68,
        merge: 33,
      };
      if (cse && prior && text !== prior.text) {
        const previous = cadence.get(el),
          stamp = now();
        // When several changes arrive before the first paint there is no visible trajectory to preserve.
        const burst =
          !run && merged >= 3
            ? 2
            : previous && stamp - previous.at < profile.gate
              ? previous.burst + 1
              : 0;
        cadence.set(el, {
          at: stamp,
          burst,
          merge: profile.merge,
        });
        // A short interruption inherits momentum. Sustained bursts paint just the latest value.
        if (burst >= 2)
          return {
            el,
            num,
            text,
          };
        if (burst === 1 && kind !== "clock")
          profile = studio?.roll?.("burst") || profile;
      }
      const ok =
        visible &&
        el.isConnected &&
        el.animate &&
        !studio?.blocked("digits") &&
        Number.isFinite(prior?.num) &&
        Number.isFinite(num) &&
        motion.allowDecoration();
      if (prior?.text === text && (!run || (ok && scale() > 0)))
        return {
          el,
          num,
          text,
          same: true,
        };
      const factor = ok ? scale() : 0;
      const plain = {
        el,
        num,
        text,
      };
      if (
        !factor ||
        num === prior.num ||
        text.length > 64 ||
        (!cse && now() - (stamps.get(el) || -1e12) < 90)
      )
        return plain;
      if (prior.text.length > 64) return plain;

      const next = parts(text),
        prev = parts(prior.text);
      const positions = new Map();
      if (kind === "clock") {
        const previous = clockPlaces(prev);
        for (const [key, i] of clockPlaces(next)) positions.set(i, previous.get(key));
      }
      const rows = next.map((ch, i) => {
        const pos = kind === "clock" ? positions.get(i) : prev.length - next.length + i;
        const digit = /^[0-9]$/.test(ch),
          before = prev[pos];
        const old = run?.cells.get(pos);
        const sample = old && tracks?.samplePoseTrack(old.path, old.animation);
        return {
          ch,
          digit,
          before,
          old,
          sample,
          change: digit && /^[0-9]$/.test(before) && ch !== before,
        };
      });
      let changes = 0, moving = 0;
      for (const row of rows) {
        if (row.change) changes++;
        if ((row.change || row.sample) && ++moving > 6) return plain;
      }
      if (!changes) return plain;
      const width =
        !el.classList.contains("cs-run-time") && next.length !== prev.length
          ? (cse ? cse.geometry.rect(el) : el.getBoundingClientRect()).width
          : null;
      return {
        ...plain,
        kind,
        profile,
        changes,
        rows,
        width,
        rising: num > prior.num,
        factor,
        delay: run ? 0 : Math.min(index, 3) * 12 * factor,
      };
    }
    function commit({
      el,
      num,
      text,
      same,
      kind,
      profile,
      changes,
      rows,
      width,
      rising,
      factor,
      delay,
    }) {
      values.set(el, {
        num,
        text,
      });
      if (same) return;
      const clock = kind === "clock";
      if (clock && !rows && el.isConnected && !studio?.blocked("digits")) {
        rows = parts(text).map(ch => ({ ch, digit: /^[0-9]$/.test(ch) }));
        profile = { duration: 0, lag: 0 };
        changes = 0;
        factor = 1;
      }
      if (!rows || !el.isConnected || studio?.blocked("digits")) {
        halt(el);
        if (el.firstChild?.nodeType === 3 && el.childNodes.length === 1) {
          if (el.firstChild.data !== text) el.firstChild.data = text;
        } else if (el.textContent !== text) el.textContent = text;
        return;
      }
      halt(el, false);
      if (changes) stamps.set(el, now());
      const make = (cls) => {
        const labelSpan = el.ownerDocument.createElement("span");
        labelSpan.className = cls;
        return labelSpan;
      };
      const cache = pool.get(el) || {
        strip: make("csb-usage-reel"),
        nodes: [],
      };
      pool.set(el, cache);
      const { strip, nodes } = cache,
        animations = [],
        cells = new Map(),
        children = [];
      const run = {
        animations,
        cells,
        widthTask: 0,
      };
      // One pitch per change. Lead with units and let carries follow.
      const pace = Math.min(1.45, Math.max(0.78, factor));
      const timing = {
        duration: Math.round(profile.duration * pace),
        easing: clock ? "cubic-bezier(.25,.46,.27,1)" : "cubic-bezier(.34,.08,.22,1)",
      };
      let remaining = changes;
      // Compress long carry chains smoothly without starting several digits together.
      const step = Math.min(profile.lag, 160 / Math.max(1, changes - 1));
      rows.forEach(({ ch, digit, before, old, sample, change }, i) => {
        const lag = change ? step * --remaining : 0;
        const node = (nodes[i] ??= {
          wrap: make(""),
          track: make("csb-usage-digits"),
          labels: [],
        });
        const { wrap, track, labels } = node;
        children.push(wrap);
        wrap.className = digit ? "csb-usage-digit" : "csb-usage-sep";
        if (!digit) {
          wrap.textContent = ch;
          return;
        }
        const label = (s, j, hidden) => {
          const item = (labels[j] ??= make(""));
          if (item.textContent !== s) item.textContent = s;
          if (hidden !== (item.getAttribute("aria-hidden") === "true")) {
            if (hidden) item.setAttribute("aria-hidden", "true");
            else item.removeAttribute("aria-hidden");
          }
          return item;
        };
        if (!change && !sample) {
          const fixed = label(ch, 0, false);
          if (wrap.firstChild !== fixed) wrap.replaceChildren(fixed);
          return;
        }
        let chars = [before],
          start = 0,
          velocity = null;
        if (sample) {
          const y = Math.max(0, Math.min(old.chars.length - 1, sample.pose.y));
          const base = Math.floor(y);
          chars = old.chars.slice(base, Math.ceil(y) + 1);
          start = y - base;
          velocity = sample.velocity;
        }
        let end = chars.indexOf(ch);
        if (end < 0) {
          if (rising) {
            end = chars.length;
            chars.push(ch);
          } else {
            chars.unshift(ch);
            start++;
            end = 0;
          }
        }
        if (Math.abs(end - start) < 0.001) {
          const fixed = label(ch, 0, false);
          if (wrap.firstChild !== fixed) wrap.replaceChildren(fixed);
          return;
        }
        track.replaceChildren(...chars.map((s, j) => label(s, j, j !== end)));
        wrap.replaceChildren(track);
        const path = motion.poseTransition?.(
          {
            y: start,
          },
          {
            y: end,
          },
          timing.duration,
          timing.easing,
          velocity,
        ) || {
          poses: [
            {
              y: start,
            },
            {
              y: end,
            },
          ],
          offsets: [0, 1],
          timing,
        };
        for (const p of path.poses)
          p.y = Math.max(0, Math.min(chars.length - 1, p.y));
        const frames = path.poses.map(({ y }, j) => ({
          transform:
            y === 0
              ? "translateY(0)"
              : "translateY(" + (-100 * y) / chars.length + "%)",
          ...(path.poses.length > 2
            ? {
                offset: path.offsets[j],
              }
            : {}),
        }));
        try {
          const animation = motion.animate(
            track,
            frames,
            {
              id: "claude-usage-digit",
              ...path.timing,
              delay: sample ? 0 : Math.round(delay + lag * pace),
              fill: "both",
            },
            "usage",
            true,
          );
          if (animation) {
            cells.set(i, {
              animation,
              path,
              chars,
            });
            animations.push(animation);
            return;
          }
        } catch {}
        wrap.replaceChildren(label(ch, 0, false));
      });
      nodes.length = rows.length;
      if (strip.children.length !== children.length ||
          children.some((child, i) => strip.children[i] !== child))
        strip.replaceChildren(...children);
      el.classList.add("is-rolling");
      if (el.firstChild !== strip) el.replaceChildren(strip);
      active.set(el, run);
      function settle() {
        if (!clock) return halt(el);
        // Keep the same baseline, spacing and wrapper nodes between ticks.
        for (const [i, cell] of cells) {
          const node = nodes[i];
          node.wrap.replaceChildren(node.labels[cell.chars.indexOf(rows[i].ch)]);
        }
        halt(el, false);
        el.classList.remove("is-rolling");
      }
      let pending = 0;
      function follow(a) {
        if (!a?.finished?.then) return;
        pending++;
        const done = () => {
          if (--pending === 0 && active.get(el) === run) settle();
        };
        a.finished.then(done, done);
      }
      for (const a of animations) follow(a);
      if (width != null && width > 0) {
        const resize = (w) => {
          run.widthTask = 0;
          if (
            active.get(el) !== run ||
            !el.isConnected ||
            Math.abs(w - width) < 1
          )
            return;
          try {
            const a = motion.animate(
              strip,
              [
                {
                  transform: "scaleX(" + (width / Math.max(1,w)) + ")",
                },
                {
                  transform: "none",
                },
              ],
              {
                id: "claude-usage-number",
                duration: 320 * pace,
                delay,
                easing: timing.easing,
                fill: "backwards",
              },
              "usage",
              true,
            );
            if (a) {
              animations.push(a);
              follow(a);
            }
          } catch {}
        };
        if (cse)
          run.widthTask = cse.schedulePipeline(
            () => cse.geometry.rect(strip).width,
            null,
            resize,
          );
        else resize(strip.getBoundingClientRect().width);
      }
      if (!pending) settle();
    }
    function update(el, num, text, index, visible, kind = "number") {
      const waiting = queued.get(el);
      if (
        waiting &&
        !waiting.measured &&
        visible &&
        el.isConnected &&
        !studio?.blocked("digits")
      ) {
        if (waiting.text !== text) waiting.merged++;
        waiting.kind = kind;
        waiting.num = num;
        waiting.text = text;
        waiting.index = index;
        return;
      }
      if (!cse) {
        commit({kind, ...measure({ el, num, text, index, visible, kind })});
        return;
      }
      if (
        !visible ||
        !el.isConnected ||
        studio?.blocked("digits") ||
        !values.has(el)
      ) {
        queued.delete(el);
        commit({
          el,
          num,
          text,
          kind,
        });
        return;
      }
      const current = values.get(el);
      if (!waiting && current?.text === text &&
          (!active.has(el) || (Number.isFinite(num) && Number.isFinite(current.num) &&
            el.animate && motion.allowDecoration() && scale() > 0))) {
        current.num = num;
        return;
      }
      queued.set(el, { el, num, text, index, visible, kind, merged: 0 });
      const c = cadence.get(el);
      // Only gate the usage counter during sustained bursts. A trailing CSE pass always paints the last value.
      const left = c?.burst >= 2 ? c.merge - (now() - c.at) : 0;
      if (left > 1 && !frame) {
        if (!wake)
          wake = setTimeout(() => {
            wake = 0;
            schedule();
          }, left);
      } else schedule();
    }
    function schedule() {
      if (frame || !queued.size) return;
      if (wake) {
        clearTimeout(wake);
        wake = 0;
      }
      frame = cse.schedulePipeline(
        () => {
          const batch = [];
          for (const t of queued.values()) {
            t.measured = true;
            batch.push([t, measure(t)]);
          }
          return batch;
        },
        null,
        (batch) => {
          frame = 0;
          for (const [t, item] of batch)
            if (queued.get(t.el) === t) {
              queued.delete(t.el);
              commit({kind:t.kind, ...item});
            }
          schedule();
        },
      );
      if (!frame) stop();
    }
    function stop() {
      if (wake) {
        clearTimeout(wake);
        wake = 0;
      }
      if (frame) cse.cancel(frame);
      frame = 0;
      for (const t of queued.values())
        commit({
          el: t.el,
          num: t.num,
          text: t.text,
        });
      queued.clear();
      for (const el of active.keys()) halt(el);
    }
    return {
      update,
      stop,
    };
  }
  const { samplePoseTrack } = poseModule,
    Le = "cubic-bezier(.22, 1, .36, 1)",
    me = "cubic-bezier(.33, 1, .68, 1)",
    ue = 48,
    ye = 240;
  function createUsageMotion(J, m) {
    const D = new Map(),
      te = new Set(),
      I = new Set();
    let V = null,
      f = null;
    const stop = (s) => {
        const h = D.get(s);
        if (h) {
          (D.delete(s), s === "range-size" && (f = null));
          try {
            h.cancel();
          } catch {}
        }
      },
      N = () => {
        for (const s of te)
          try {
            s.cancel();
          } catch {}
        te.clear();
        for (const s of I)
          try {
            s.remove();
          } catch {}
        (I.clear(),
          V && (V.removeAttribute("data-usage-flipping"), (V = null)));
      },
      X = (s) =>
        s?.isConnected &&
        typeof s.animate == "function" &&
        m() > 0 &&
        J.motion.allowDecoration(),
      q = (s, h, a, v, r = Le, z = null) => {
        if ((stop(s), !X(h))) return null;
        const Y = z || {
            duration: v * m(),
            easing: r,
          },
          H = J.motion.animate(h, a, Y, "usage", !0);
        D.set(s, H);
        const K = () => {
          D.get(s) === H && (D.delete(s), s === "range-size" && (f = null));
        };
        return (H.finished?.then?.(K, K), H);
      },
      stopRange = () => {
        (stop("range-size"), stop("range-content"), N());
      },
      G = (s, h) => {
        if (!s) return;
        te.add(s);
        const a = () => {
          (te.delete(s),
            h?.(),
            te.size === 0 &&
              V &&
              (V.removeAttribute("data-usage-flipping"), (V = null)));
        };
        s.finished?.then?.(a, a);
      },
      _ = (s) =>
        J?.geometry?.measure
          ? J.geometry.measure(s)
          : s((h) => h.getBoundingClientRect());
    return {
      isAnimatingRange() {
        return D.has("range-size") || te.size > 0;
      },
      beforeRange(s) {
        const h =
          !studio.blocked("heat") && X(s) ? _((a) => a(s).height) : null;
        return (stopRange(), h);
      },
      afterRange(s, h, a) {
        if (a === null) return;
        const r = _((z) => z(s).height);
        (Math.abs(r - a) >= 1 &&
          q(
            "range-size",
            s,
            [
              {
                transform: "scaleY(" + (a / Math.max(1,r)) + ")",
              },
              {
                transform: "none",
              },
            ],
            210,
          ),
          void 0);
      },
      beforeRangeKeyed(s, h = null, a = null) {
        if (studio.blocked("heat") || !X(s)) return (stopRange(), null);
        let v = null;
        const r = D.get("range-size");
        if (r && f) {
          const K = samplePoseTrack(f, r);
          K?.velocity && Number.isFinite(K.velocity.y) && (v = K.velocity.y);
        }
        let z = null,
          Y = null;
        const H = new Map();
        return (
          _((K) => {
            if (((z = K(s).height), h?.isConnected && (Y = K(h)), a?.size))
              for (const [b, u] of a) {
                if (!u.cell?.isConnected) continue;
                const t = K(u.cell);
                t.width > 0 &&
                  t.height > 0 &&
                  H.set(b, {
                    rect: t,
                    level: u.cell.dataset.level || "",
                  });
              }
          }),
          stopRange(),
          {
            height: z,
            heightVelocity: v,
            wrapRect: Y,
            cellRects: H,
          }
        );
      },
      afterRangeKeyed(s, h, a, v, r, z, Y, H = 0, K = 0) {
        if (!v || studio.blocked("heat") || !X(s)) return;
        const b = m(),
          u = _((c) => c(s).height);
        // Measure children before the parent scale enters the animation stack.
        const canFlip = h?.isConnected && v.cellRects.size;
        const t = [];
        let o = null;
        if (canFlip) (_((c) => {
          a?.isConnected && (o = c(a));
          for (let index = 0; index < r.length; index++) {
            const A = r[index],
              R = v.cellRects.get(A.serial);
            if (!R || !A.cell?.isConnected) continue;
            const Z = c(A.cell),
              fe = R.rect.left - Z.left,
              T = R.rect.top - Z.top,
              width = R.rect.width,
              height = R.rect.height,
              nw = Z.width,
              nh = Z.height,
              sc = width > 0 && nw > 0 ? width / nw : 1,
              sh = height > 0 && nh > 0 ? height / nh : 1;
            if (
              Math.abs(fe) >= 1 ||
              Math.abs(T) >= 1 ||
              Math.abs(sc - 1) > 0.02 ||
              Math.abs(sh - 1) > 0.02
            ) {
              const xe = A.serial === H || A.serial === K ? 0 : 1;
              t.push({
                cell: A.cell,
                dx: fe,
                dy: T,
                sx: sc,
                sy: sh,
                priority: xe,
              });
            }
          }
        }),
          t.length > 1 && t.sort((c, d) => c.priority - d.priority));
        if (Math.abs(u - v.height) >= 1)
          if (J?.motion?.poseTransition && Number.isFinite(v.heightVelocity)) {
            const c = J.motion.poseTransition(
                {
                  y: v.height,
                },
                {
                  y: u,
                },
                220 * b,
                Le,
                {
                  y: Math.max(-2.4, Math.min(2.4, v.heightVelocity)),
                },
              ),
              d = c.poses.map((A, R) => ({
                transform: "scaleY(" + (Math.max(0,A.y) / Math.max(1,u)) + ")",
                offset: c.offsets[R],
              }));
            q("range-size", s, d, 220, Le, c.timing) && (f = c);
          } else {
            const c = {
              poses: [
                {
                  y: v.height,
                },
                {
                  y: u,
                },
              ],
              offsets: [0, 1],
              timing: {
                duration: 220 * b,
                easing: Le,
              },
              physical: !1,
            };
            q(
              "range-size",
              s,
              [
                {
                  transform: "scaleY(" + (v.height / Math.max(1,u)) + ")",
                },
                {
                  transform: "none",
                },
              ],
              220,
              Le,
            ) && (f = c);
          }
        if (!canFlip) return;
        const length = t.length,
          x = length > 1 ? Math.min(14, (ue * 1.5) / length) : 0,
          L = z.length > 1 ? Math.min(9, (ue * 1.5) / z.length) : 0;
        let l = !1;
        for (let index = 0; index < t.length; index++) {
          if (!J.motion.allowDecoration()) {
            l = !0;
            break;
          }
          const { cell, dx: A, dy: R, sx: SC, sy: SH } = t[index],
            Z = Math.round(Math.min(ue, index * x)) * b;
          try {
            const fe = J.motion.animate(
              cell,
              [
                {
                  transformOrigin: "0 0",
                  transform: `translate3d(${A.toFixed(2)}px, ${R.toFixed(2)}px, 0) scale(${SC.toFixed(4)}, ${SH.toFixed(4)})`,
                },
                {
                  transformOrigin: "0 0",
                  transform: "translate3d(0, 0, 0) scale(1, 1)",
                },
              ],
              {
                id: "claude-usage-cell-flip",
                duration: studio.heatMs * b,
                delay: Z,
                easing: Le,
                fill: "backwards",
              },
              "usage-cell",
              !0,
            );
            G(fe);
          } catch {}
        }
        if (te.size) {
          V = h;
          h.setAttribute("data-usage-flipping", "");
        }
        if (!l)
          for (let index = 0; index < z.length; index++) {
            if (!J.motion.allowDecoration()) {
              l = !0;
              break;
            }
            const cell = z[index].cell;
            if (!cell?.isConnected || typeof cell.animate != "function") continue;
            const A = Math.round(Math.min(ue, (z.length - 1 - index) * L)) * b;
            try {
              const R = J.motion.animate(
                cell,
                [
                  {
                    opacity: 0,
                    transform: "scale(0.9) translateY(1.5px)",
                  },
                  {
                    opacity: 1,
                    transform: "scale(1) translateY(0)",
                  },
                ],
                {
                  id: "claude-usage-cell-enter",
                  duration: 130 * b,
                  delay: A,
                  easing: me,
                  fill: "backwards",
                },
                "usage-cell",
                !0,
              );
              G(R);
            } catch {}
          }
        if (!l && a?.isConnected && o && Y.length > 0 && Y.length <= ye) {
          const ownerDocument = a.ownerDocument,
            exitStep = Y.length > 1 ? Math.min(7, 84 / Y.length) : 0;
          a.style.position || (a.style.position = "relative");
          for (let index = 0; index < Y.length && J.motion.allowDecoration(); index++) {
            const R = v.cellRects.get(Y[index]);
            if (!R) continue;
            const labelSpan = ownerDocument.createElement("span");
            ((labelSpan.className =
              "csb-usage-cell csb-usage-exit-proxy" +
              (R.level ? " " + R.level : "")),
              labelSpan.setAttribute("aria-hidden", "true"),
              labelSpan.setAttribute("data-day", ""),
              (labelSpan.style.left = Math.round(R.rect.left - o.left) + "px"),
              (labelSpan.style.top = Math.round(R.rect.top - o.top) + "px"),
              (labelSpan.style.width = Math.round(R.rect.width) + "px"),
              (labelSpan.style.height = Math.round(R.rect.height) + "px"),
              a.append(labelSpan),
              I.add(labelSpan));
            try {
              const fe = J.motion.animate(
                labelSpan,
                [
                  {
                    opacity: 0.55,
                    transform: "scale(1)",
                  },
                  {
                    opacity: 0,
                    transform: "scale(0.88)",
                  },
                ],
                {
                  id: "claude-usage-cell-exit",
                  duration: 100 * b,
                  delay: Math.round(Math.min(40, index * exitStep)) * b,
                  easing: me,
                  fill: "forwards",
                },
                "usage-cell",
                !0,
              );
              G(fe, () => {
                (labelSpan.remove(), I.delete(labelSpan));
              });
            } catch {
              (labelSpan.remove(), I.delete(labelSpan));
            }
          }
        }
      },
      surface(s, h = 210) {
        q(
          "surface",
          s,
          [
            {
              opacity: 0.2,
              transform: "translateY(5px)",
            },
            {
              opacity: 1,
              transform: "none",
            },
          ],
          h,
          me,
        );
      },
      details(s) {
        q(
          "details",
          s,
          [
            {
              opacity: 0.65,
              transform: "translateY(3px)",
            },
            {
              opacity: 1,
              transform: "none",
            },
          ],
          145,
          me,
        );
      },
      stop,
      stopRange,
      stopAll() {
        for (const s of [...D.keys()]) stop(s);
        N();
      },
    };
  }
  return {
    createUsageMotion,
    createUsageNumberRoll,
  };
}

