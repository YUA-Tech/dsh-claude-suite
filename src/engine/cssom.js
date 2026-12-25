export default function initCssom() {
  const U = new WeakMap();
  function observeCssom(me, ie) {
    let ue = U.get(me);
    if (ue) {
      if (!ue.active) {
        ue.active = !0;
        for (let index = 0; index < ue.hooks.length; index++) ue.hooks[index].install();
      }
    } else {
      let m = function (H, K, b, u, t = !1) {
        if (!H) return;
        const y = Object.getOwnPropertyDescriptor(H, K)?.[b];
        if (typeof y != "function") return;
        const x = new Proxy(y, {
            apply(l, c, d) {
              const A = Reflect.apply(l, c, d);
              if (!ue.active) return A;
              try {
                t
                  ? A.then(
                      () => {
                        ue.active && u(c, A);
                      },
                      () => {},
                    )
                  : u(c, A);
              } catch {}
              return A;
            },
          }),
          L = {
            installed: !1,
            install() {
              if (L.installed) return;
              const ownPropertyDescriptor = Object.getOwnPropertyDescriptor(H, K);
              if (ownPropertyDescriptor?.[b] === y)
                try {
                  (Object.defineProperty(H, K, {
                    ...ownPropertyDescriptor,
                    [b]: x,
                  }),
                    (L.installed = !0));
                } catch {}
            },
            restore() {
              if (!L.installed) return !0;
              const ownPropertyDescriptor = Object.getOwnPropertyDescriptor(H, K);
              if (ownPropertyDescriptor?.[b] !== x) return !1;
              try {
                return (
                  Object.defineProperty(H, K, {
                    ...ownPropertyDescriptor,
                    [b]: y,
                  }),
                  (L.installed = !1),
                  !0
                );
              } catch {
                return !1;
              }
            },
          };
        (L.install(), L.installed && B.push(L));
      };
      const ye = new Set(),
        B = [];
      ((ue = {
        listeners: ye,
        hooks: B,
        active: !0,
      }),
        U.set(me, ue));
      const J = (H, K) => {
          if (ue.active)
            for (const b of ue.listeners)
              try {
                b(H, K);
              } catch {}
        },
        D = me.CSSStyleSheet?.prototype,
        te = me.StyleSheet?.prototype || D,
        I = (H) => J("sheet", H),
        V = (H) => J("rule", H),
        p = (H) => J("document", H);
      for (const H of [
        "insertRule",
        "deleteRule",
        "addRule",
        "removeRule",
        "replaceSync",
      ])
        m(D, H, "value", I);
      (m(D, "replace", "value", I, !0),
        m(te, "disabled", "set", I),
        m(te, "media", "set", I),
        m(me.Document?.prototype, "adoptedStyleSheets", "set", p),
        m(me.ShadowRoot?.prototype, "adoptedStyleSheets", "set", p));
      const N = me.CSSGroupingRule?.prototype;
      for (const H of ["insertRule", "deleteRule"]) m(N, H, "value", V);
      const X = me.CSSStyleRule?.prototype;
      if (X && X !== N)
        for (const H of ["insertRule", "deleteRule"])
          Object.prototype.hasOwnProperty.call(X, H) && m(X, H, "value", V);
      const q = me.CSSKeyframesRule?.prototype;
      for (const H of ["appendRule", "deleteRule"]) m(q, H, "value", V);
      for (const [H, K] of [
        ["CSSStyleRule", "selectorText"],
        ["CSSPageRule", "selectorText"],
        ["CSSConditionRule", "conditionText"],
        ["CSSKeyframeRule", "keyText"],
      ])
        m(me[H]?.prototype, K, "set", V);
      const G = new WeakMap(),
        _ = new WeakMap();
      m(te, "media", "get", (H, K) => G.set(K, H));
      const s = (H, K) => _.set(K, H);
      (m(me.CSSMediaRule?.prototype, "media", "get", s),
        m(me.CSSImportRule?.prototype, "media", "get", s));
      const h = (H) => {
          const K = G.get(H);
          if (K) I(K);
          else {
            const b = _.get(H);
            b && V(b);
          }
        },
        a = me.MediaList?.prototype;
      for (const H of ["appendMedium", "deleteMedium"]) m(a, H, "value", h);
      m(a, "mediaText", "set", h);
      const v = new WeakMap(),
        r = new WeakMap();
      m(me.CSSStyleRule?.prototype, "styleMap", "get", (H, K) => v.set(K, H));
      const z = (H, K) => r.set(K, H);
      for (const H of ["Element", "HTMLElement", "SVGElement", "MathMLElement"])
        m(me[H]?.prototype, "attributeStyleMap", "get", z);
      const Y = (H) => {
        const K = v.get(H);
        if (K) V(K);
        else {
          const b = r.get(H);
          b && J("element", b);
        }
      };
      for (const H of ["set", "append", "delete", "clear"])
        m(me.StylePropertyMap?.prototype, H, "value", Y);
    }
    return (
      ue.listeners.add(ie),
      () => {
        if (!ue.listeners.delete(ie) || ue.listeners.size > 0) return;
        ue.active = !1;
        let ye = !0;
        for (let B = ue.hooks.length - 1; B >= 0; B--)
          ue.hooks[B].restore() || (ye = !1);
        ye && U.delete(me);
      }
    );
  }
  return {
    observeCssom,
  };
}
