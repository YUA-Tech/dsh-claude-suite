const groups = [
  ["groupBy", "view", [
    ["projects", "viewProjects", "M3 7V5q0-2 2-2h5l3 3h6q2 0 2 2v10q0 2-2 2H5q-2 0-2-2V7ZM3 10h18"],
    ["tree", "viewTree", "M3 3h9v6H3zM12 15h9v6h-9zM6 9v7q0 2 2 2h4"],
    ["flat", "viewFlat", "M3 5h1m4 0h13M3 12h1m4 0h13M3 19h1m4 0h13"],
    ["time", "viewTime", "M4 11a8.5 8.5 0 1 1 2 7M4 5v6h6m2-4v6l3 2"],
  ]],
  ["orderBy", "order", [
    ["manual", "orderManual", "M7 20V4L3 8m4-4 4 4m6-4v16l4-4m-4 4-4-4"],
    ["recent", "orderRecent", "M21 12a9 9 0 1 1-18 0 9 9 0 1 1 18 0M12 7v5l3 2"],
  ]],
  ["archiveFilter", "archive", [
    ["hide", "hideArchived", "M3 3l18 18M9 4h12v5h-6M5 5H3v4h6m-4 0v10q0 1 1 1h11m2-5V9"],
    ["show", "showAllArchived", "M4 4h16q2 0 2 2v10q0 2-2 2H9l-5 3v-3q-2 0-2-2V6q0-2 2-2ZM7 9h10M7 13h6"],
    ["only", "onlyArchived", "M3 4h18v5H3zM5 9v10q0 1 1 1h12q1 0 1-1V9M10 13h4"],
  ]],
  ["density", "density", [
    ["compact", "densityCompact", "M3 8h18M3 12h18M3 16h18"],
    ["standard", "densityStandard", "M3 6h18M3 12h18M3 18h18"],
    ["comfortable", "densityComfortable", "M3 4h18M3 12h18M3 20h18"],
  ]],
];

export default function initControls({ isComposing }) {
  function createSidebarControls(React, ue, ye, cse, cssCompute) {
    const clock = cse?.frames?.sidebar ?? ue;
    const createElement = React.createElement, document = ue.document;
    const icon = (path, name, size = 16) => ye.opticalIcon?.([path], size, name, 1.1);
    function ViewOptions({
      t, view, order, archive, density = "standard", counts,
      selectMode, disabled, onPick, onToggleBatch, onReset,
    }) {
      const trigger = React.useRef(null), menu = React.useRef(null);
      const [open, setOpen] = React.useState(false);
      const location = React.useRef(null);
      const [, redraw] = React.useState(0);
      const measure = () => {
        const anchor = trigger.current;
        if (!anchor || anchor.isConnected === false) return null;
        const rail = anchor.closest?.("nav.csb");
        const rect = el => cse?.geometry?.rect ? cse.geometry.rect(el) : el.getBoundingClientRect();
        return { anchor, trigger: rect(anchor), rail: rail && rect(rail) };
      };
      const show = () => {
        location.current = measure();
        setOpen(!!location.current);
      };
      const close = restore => {
        location.current = null;
        setOpen(false);
        if (restore) trigger.current?.focus({ preventScroll: true });
      };
      React.useEffect(() => {
        if (!open) return;
        menu.current?.querySelector('[aria-checked="true"]')?.focus();
        const outside = event => {
          if (!menu.current?.contains(event.target) && !trigger.current?.contains(event.target)) close();
        };
        let frame = 0;
        const commit = next => {
          frame = 0;
          if (!next || next.anchor !== trigger.current) return close();
          location.current = next;
          redraw(n => n + 1);
        };
        const invalidate = () => {
          if (frame) return;
          if (cse?.schedulePipeline) frame = cse.schedulePipeline(measure, null, commit);
          else commit(measure());
        };
        const onScroll = event => {
          if (event.target === document || event.target?.contains?.(trigger.current)) invalidate();
        };
        const observer = ue.ResizeObserver && new ue.ResizeObserver(invalidate);
        if (trigger.current) {
          observer?.observe(trigger.current);
          const rail = trigger.current.closest?.("nav.csb");
          if (rail) observer?.observe(rail);
        }
        const offTheme = cssCompute?.onInvalidate?.(invalidate);
        const offActivity = cse?.onActivity?.(paused => { if (!paused) invalidate(); });
        document.addEventListener("scroll", onScroll, true);
        document.addEventListener("pointerdown", outside, true);
        ue.addEventListener("resize", invalidate);
        return () => {
          observer?.disconnect();
          offTheme?.();
          offActivity?.();
          if (frame) cse.cancel(frame);
          document.removeEventListener("scroll", onScroll, true);
          document.removeEventListener("pointerdown", outside, true);
          ue.removeEventListener("resize", invalidate);
        };
      }, [open]);
      React.useEffect(() => { if (disabled) close(); }, [disabled]);

      const values = { view, order, archive, density };
      const cached = open && location.current, rect = cached?.trigger, side = cached?.rail;
      const below = rect ? ue.innerHeight - rect.bottom - 12 : 0;
      const above = rect ? rect.top - Math.max(0, side?.top || 0) - 12 : 0;
      const down = below >= 430 || below >= above;
      const left = Math.max(0, side?.left ?? 0) + 8;
      const right = Math.min(ue.innerWidth, side?.right ?? ue.innerWidth) - 8;
      const width = Math.min(274, Math.max(0, right - left));
      const style = rect && {
        left: Math.max(left, Math.min(rect.right - width, right - width)),
        ...(down ? { top: rect.bottom + 4 } : { bottom: ue.innerHeight - rect.top + 4 }),
        maxHeight: Math.max(0, down ? below : above),
        width,
      };
      const navigate = event => {
        if (isComposing(event)) return;
        const { key } = event;
        if (key === "Tab") { close(true); return; }
        if (!["ArrowDown", "ArrowUp", "ArrowRight", "ArrowLeft", "Home", "End", "Escape"].includes(key)) return;
        event.preventDefault();
        event.stopPropagation();
        if (key === "Escape") return close(true);
        const items = [...menu.current.querySelectorAll("button:not(:disabled)")];
        const index = items.indexOf(document.activeElement);
        const row = document.activeElement?.parentElement;
        const grid = row?.dataset?.choice === "view";
        const firstRow = grid && [...row.querySelectorAll("button[role=menuitemradio]")].indexOf(document.activeElement) < 2;
        const step = key === "ArrowDown" ? (firstRow ? 2 : 1) :
          key === "ArrowUp" ? (grid && !firstRow ? -2 : -1) : key === "ArrowRight" ? 1 : -1;
        items[key === "Home" ? 0 : key === "End" ? items.length - 1 :
          (index + step + items.length) % items.length]?.focus();
      };
      // A button can change selection repeatedly without unmounting. Keep its
      // elevation tied to aria-checked instead of a one-time surface mark.
      const button = { type: "button", tabIndex: -1, className: "csb-menu-item", "data-claude-soft-exempt": "" };
      return createElement(React.Fragment, null,
        createElement("button", {
          type: "button", ref: trigger,
          className: "csb-sec-btn csb-options-trigger" + (selectMode || open ? " is-on" : ""),
          title: t("viewOptions"), "aria-label": t("viewOptions"),
          "aria-haspopup": "menu", "aria-expanded": open, disabled,
          onClick: () => open ? close() : show(),
          onKeyDown: event => {
            if (event.key === "ArrowDown" && !isComposing(event)) {
              event.preventDefault();
              show();
            }
          },
        }, createElement(ye.ViewOptionsIcon, { active: open || selectMode })),
        rect ? createElement("div", {
          ref: menu, className: "csb-menu csb-view-options", role: "menu",
          "aria-label": t("viewOptions"), style, onKeyDown: navigate,
          "data-tight": style.maxHeight < 430 || width < 236 ? "" : undefined,
          onBlur: event => {
            if (!menu.current?.contains(event.relatedTarget) && !trigger.current?.contains(event.relatedTarget)) close();
          },
        },
        groups.map(([label, name, choices]) =>
          createElement("div", { key: name, "data-choice": name, role: "group", "aria-label": t(label) },
            createElement("div", { className: "csb-view-options-label" },
              createElement("span", { "aria-hidden": true }, t(label)),
              name === "view" && onReset && createElement("button", {
                ...button, className: "csb-view-reset", role: "menuitem", onClick: onReset,
              }, icon("M4 10a8 8 0 1 1 1 7M4 4v6h6", "reset", 13), t("resetView"))),
            choices.map(([value, copy, path]) => {
              const selected = values[name] === value;
              const filter = name === "archive";
              return createElement("button", {
                ...button, key: value, role: "menuitemradio", "aria-checked": selected,
                "data-value": value,
                onClick: () => { if (!selected) onPick(name, value); },
              }, icon(path, value),
              createElement("span", { className: "csb-view-option-text" }, t(copy)),
              filter && counts && createElement("span", { className: "csb-view-count" }, counts[value]),
              filter && createElement("span", { className: "csb-view-check" },
                selected && icon("m4 12 5 5L20 6", "check", 15)));
            }),
          ),
        ),
        onToggleBatch && createElement("button", {
          ...button, role: "menuitem", className: "csb-menu-item csb-view-batch",
          onClick: () => { close(true); onToggleBatch(); },
        }, createElement(ye.BatchIcon, { active: selectMode }), t(selectMode ? "exitSelection" : "selectSessions")),
        ) : null,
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
            clock.requestAnimationFrame?.(() => {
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
                                clock.requestAnimationFrame?.(() =>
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
