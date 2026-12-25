export default function initControls(selectorsModule) {
  const { isComposing } = selectorsModule,
    Le = [
      [
        "groupBy",
        "view",
        [
          ["projects", "viewProjects"],
          ["flat", "viewFlat"],
          ["time", "viewTime"],
        ],
      ],
      [
        "orderBy",
        "order",
        [
          ["manual", "orderManual"],
          ["recent", "orderRecent"],
        ],
      ],
      [
        "archiveFilter",
        "archive",
        [
          ["hide", "hideArchived"],
          ["show", "showAllArchived"],
          ["only", "onlyArchived"],
        ],
      ],
      [
        "density",
        "density",
        [
          ["compact", "densityCompact"],
          ["standard", "densityStandard"],
          ["comfortable", "densityComfortable"],
        ],
      ],
    ];
  function createSidebarControls(React, ue, ye) {
    const createElement = React.createElement,
      document = ue.document;
    function ViewOptions({
      t: te,
      view: I,
      order: V,
      archive: f,
      density: p = "standard",
      selectMode: N = !1,
      disabled: X,
      onPick: q,
      onToggleBatch: j,
    }) {
      const G = React.useRef(null),
        _ = React.useRef(null),
        [s, h] = React.useState(!1),
        a = (t = !1) => {
          (h(!1),
            t &&
              G.current?.focus({
                preventScroll: !0,
              }));
        };
      (React.useEffect(() => {
        if (!s) return;
        _.current?.querySelector('[aria-checked="true"]')?.focus({
          preventScroll: !0,
        });
        const t = (y) => {
            !_.current?.contains(y.target) &&
              !G.current?.contains(y.target) &&
              a();
          },
          o = () => a(!0);
        return (
          document.addEventListener("pointerdown", t, !0),
          ue.addEventListener("resize", o),
          () => {
            (document.removeEventListener("pointerdown", t, !0),
              ue.removeEventListener("resize", o));
          }
        );
      }, [s]),
        React.useEffect(() => {
          X && h(!1);
        }, [X]));
      const v = {
          view: I,
          order: V,
          archive: f,
          density: p,
        },
        r = s ? G.current?.getBoundingClientRect() : null,
        side = r ? G.current?.closest?.("nav.csb")?.getBoundingClientRect?.() : null,
        z = r ? ue.innerHeight - r.bottom - 12 : 0,
        Y = r ? r.top - 12 : 0,
        H = z >= 420 || z >= Y,
        K = Math.min(440, Math.max(80, H ? z : Y)),
        b = Math.min(274, Math.max(0, (side ? side.width : ue.innerWidth) - 16)),
        u = r
          ? {
              left: Math.max((side?.left ?? 0) + 8, Math.min(r.right - b, (side?.right ?? ue.innerWidth) - b - 8)),
              ...(H
                ? {
                    top: r.bottom + 4,
                  }
                : {
                    bottom: ue.innerHeight - r.top + 4,
                  }),
              maxHeight: K,
              width: b,
            }
          : void 0;
      return createElement(
        React.Fragment,
        null,
        createElement(
          "button",
          {
            type: "button",
            ref: G,
            className: "csb-sec-btn csb-options-trigger" + (N ? " is-on" : ""),
            title: te("viewOptions"),
            "aria-label": te("viewOptions"),
            "aria-haspopup": "menu",
            "aria-expanded": s,
            disabled: X,
            onClick: () => h((t) => !t),
            onKeyDown: (event) => {
              event.key !== "ArrowDown" ||
                isComposing(event) ||
                (event.preventDefault(), h(!0));
            },
          },
          createElement(ye.ViewOptionsIcon, { active: N }),
        ),
        s && r
          ? createElement(
              "div",
              {
                ref: _,
                className: "csb-menu csb-view-options",
                role: "menu",
                "aria-label": te("viewOptions"),
                style: u,
                onBlur: (t) => {
                  !_.current?.contains(t.relatedTarget) &&
                    !G.current?.contains(t.relatedTarget) &&
                    a();
                },
                onKeyDown: (event) => {
                  if (isComposing(event)) return;
                  let o;
                  const y = [
                      ..._.current.querySelectorAll(
                        '[role="menuitemradio"], [role="menuitem"]',
                      ),
                    ],
                    x = y.indexOf(document.activeElement);
                  if (event.key === "ArrowDown" || event.key === "ArrowRight") o = (x + 1) % y.length;
                  else if (event.key === "ArrowUp" || event.key === "ArrowLeft")
                    o = (x + y.length - 1) % y.length;
                  else if (event.key === "Home") o = 0;
                  else if (event.key === "End") o = y.length - 1;
                  else if (event.key === "Escape") a(!0);
                  else return;
                  (event.preventDefault(), event.stopPropagation(), y[o]?.focus());
                },
              },
              Le.map(([t, o, y]) =>
                createElement(
                  "div",
                  {
                    key: o,
                    "data-choice": o,
                    role: "group",
                    "aria-label": te(t),
                  },
                  createElement(
                    "div",
                    {
                      className: "csb-view-options-label",
                      "aria-hidden": !0,
                    },
                    te(t),
                  ),
                  y.map(([x, L]) =>
                    createElement(
                      "button",
                      {
                        key: x,
                        type: "button",
                        role: "menuitemradio",
                        "aria-checked": v[o] === x,
                        tabIndex: -1,
                        className: "csb-menu-item",
                        onClick: () => {
                          (a(!0), q(o, x));
                        },
                      },
                      createElement(
                        "span",
                        {
                          className: "csb-view-option-text",
                        },
                        te(L),
                      ),

                    ),
                  ),
                ),
              ),
              typeof j == "function"
                ? createElement(
                    "div",
                    {
                      key: "batch-group",
                      role: "group",
                    },
                    createElement(
                      "button",
                      {
                        type: "button",
                        role: "menuitem",
                        tabIndex: -1,
                        className: "csb-menu-item" + (N ? " is-on" : ""),
                        onClick: () => {
                          (a(!0), j());
                        },
                      },
                      createElement(
                        "span",
                        {
                          className: "csb-menu-icon",
                          "aria-hidden": !0,
                        },
                        createElement(ye.BatchIcon, {
                          active: N,
                        }),
                      ),
                      createElement(
                        "span",
                        {
                          className: "csb-view-option-text",
                        },
                        te(N ? "exitSelection" : "selectSessions"),
                      ),
                    ),
                  )
                : null,
            )
          : null,
      );
    }
    function WorkspaceDialog({
      actions: te,
      request: I,
      onSettle: V,
      onCreated: f,
      t: p,
    }) {
      const N = React.useRef(null),
        X = React.useRef(null),
        q = React.useRef(null),
        j = React.useRef(!1),
        G = React.useRef(!0),
        _ = React.useId(),
        s = React.useId(),
        h = I.action === "add",
        a = I.action === "delete",
        v = p(h ? "addWorkspace" : a ? "removeWorkspace" : "renameWorkspace"),
        [r, z] = React.useState(h ? I.path || "" : I.displayTitle),
        [Y, H] = React.useState(!1),
        [K, b] = React.useState("");
      React.useLayoutEffect(() => {
        const y = N.current;
        if (y && !y.open)
          try {
            y.showModal();
          } catch {}
        return (
          (G.current = !0),
          (a ? q : X).current?.focus(),
          !h && !a && X.current?.select(),
          () => {
            G.current = !1;
            try {
              y?.open && y.close();
            } catch {}
          }
        );
      }, []);
      const u = () => {
          (V(),
            ue.requestAnimationFrame?.(() => {
              if (
                document.activeElement &&
                document.activeElement !== document.body &&
                document.activeElement !== N.current
              )
                return;
              (I.trigger?.isConnected
                ? I.trigger
                : document.querySelector(".csb-add-workspace")
              )?.focus({
                preventScroll: !0,
              });
            }));
        },
        t = async (y) => {
          if (!j.current) {
            ((j.current = !0), H(!0), b(""));
            try {
              await y();
            } catch (error) {
              G.current &&
                b(
                  error instanceof Error && error.message
                    ? error.message
                    : p("actionFailed"),
                );
            } finally {
              ((j.current = !1), G.current && H(!1));
            }
          }
        },
        o = r.trim();
      return createElement(
        "dialog",
        {
          ref: N,
          className: "csb-delete-dialog csb-workspace-dialog",
          "aria-modal": !0,
          "aria-labelledby": _,
          "aria-describedby": a ? s : void 0,
          "aria-busy": Y || void 0,
          onCancel: (event) => {
            (event.preventDefault(), j.current || u());
          },
        },
        createElement(
          "form",
          {
            className: "csb-delete-form",
            onSubmit: (event) => {
              (event.preventDefault(),
                !(!a && (!o || (!h && o === I.displayTitle))) &&
                  t(async () => {
                    (h
                      ? f(await te.createWorkspace(o))
                      : a
                        ? await te.removeWorkspace(I.workspaceId)
                        : await te.renameWorkspace(I.workspaceId, o),
                      G.current && u());
                  }));
            },
          },
          createElement(
            "h2",
            {
              id: _,
            },
            v,
          ),
          a
            ? createElement(
                React.Fragment,
                null,
                createElement(
                  "p",
                  {
                    className: "csb-delete-name",
                  },
                  I.displayTitle,
                ),
                createElement(
                  "p",
                  {
                    id: s,
                  },
                  p("removeWorkspaceDescription"),
                ),
              )
            : createElement(
                "div",
                {
                  className: "csb-workspace-input-line",
                },
                createElement("input", {
                  ref: X,
                  className: "csb-rename-input",
                  type: "text",
                  required: !0,
                  value: r,
                  disabled: Y,
                  "aria-label": p(h ? "workspacePath" : "workspaceName"),
                  placeholder: p(h ? "workspacePath" : "workspaceName"),
                  onChange: (y) => {
                    (z(y.target.value), b(""));
                  },
                  onKeyDown: (event) => {
                    event.key === "Enter" && isComposing(event) && event.preventDefault();
                  },
                }),
                h && te.canPickWorkspace()
                  ? createElement(
                      "button",
                      {
                        type: "button",
                        className: "csb-delete-cancel",
                        disabled: Y,
                        onClick: () => {
                          t(async () => {
                            const y = await te.pickWorkspacePath();
                            (y && G.current && z(y),
                              G.current &&
                                ue.requestAnimationFrame?.(() =>
                                  X.current?.focus(),
                                ));
                          });
                        },
                      },
                      p("chooseWorkspaceFolder"),
                    )
                  : null,
              ),
          K
            ? createElement(
                "p",
                {
                  className: "csb-delete-error",
                  role: "alert",
                },
                K,
              )
            : null,
          createElement(
            "div",
            {
              className: "csb-delete-actions",
            },
            createElement(
              "button",
              {
                ref: q,
                type: "button",
                className: "csb-delete-cancel",
                disabled: Y,
                onClick: u,
              },
              p("deleteCancel"),
            ),
            createElement(
              "button",
              {
                type: "submit",
                className: a ? "csb-delete-confirm" : "csb-workspace-commit",
                disabled: Y || (!a && (!o || (!h && o === I.displayTitle))),
              },
              Y ? p("workspacePending") : v,
            ),
          ),
        ),
      );
    }
    return {
      ViewOptions,
      WorkspaceDialog,
    };
  }
  return {
    createSidebarControls,
  };
}
