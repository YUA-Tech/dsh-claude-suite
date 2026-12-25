export default function initDialogs() {
  function createFlagSource(initialValue) {
    let currentValue = initialValue;
    const subscribers = new Set();
    return {
      getSnapshot: () => currentValue,
      subscribe: (B) => (
        subscribers.add(B),
        () => {
          subscribers.delete(B);
        }
      ),
      set: (B) => {
        if (B !== currentValue) {
          currentValue = B;
          for (const J of [...subscribers])
            try {
              J();
            } catch (error) {
              console.warn("[claude-suite] subscriber failed:", error);
            }
        }
      },
    };
  }
  function createPanelSource(ie) {
    let ue = [];
    return {
      getSnapshot: () => {
        const B = [];
        for (const m of ie.slots.entriesOfSlot("sidebar.panellist")) {
          const D = m.options.id;
          if (typeof D != "string" || D === "") continue;
          let label = m.options.label;
          if (typeof label == "function")
            try {
              label = label();
            } catch {
              label = D;
            }
          B.push({
            id: D,
            order: m.options.order ?? 0,
            label: typeof label == "string" && label !== "" ? label : D,
          });
        }
        return (
          B.sort((m, D) => m.order - D.order),
          (B.length === ue.length &&
            B.every((m, D) => {
              const te = ue[D];
              return (
                te.id === m.id && te.label === m.label && te.order === m.order
              );
            })) ||
            (ue = B),
          ue
        );
      },
      subscribe: (B) => {
        const J = ie.slots.subscribe("sidebar.panellist", B),
          m = ie.locale.subscribe(B);
        return () => {
          (J(), m());
        };
      },
    };
  }
  function createDeleteDialog(React, TrashIcon) {
    const createElement = React.createElement;
    return function ({ pending: B, t: J, actions: m }) {
      const D = React.useRef(null),
        te = React.useRef(null),
        I = React.useRef(!1),
        V = React.useRef(!0),
        f = React.useRef(!1),
        [p, N] = React.useState(!1),
        [X, q] = React.useState(null),
        review = ["deleteChanged", "deleteTimeout", "deleteBusy"].includes(X),
        [notes, setNotes] = React.useState([]),
        j = (_, s, gone, leftover) => {
          if (!f.current) {
            f.current = !0;
            try {
              D.current?.open && D.current.close();
            } catch {}
            m.finishDelete(B, _, s, gone, leftover);
          }
        };
      return (
        React.useLayoutEffect(() => {
          V.current = !0;
          const _ = D.current;
          if (_ && !_.open)
            try {
              _.showModal();
            } catch {}
          return (
            te.current?.focus(),
            () => {
              V.current = !1;
              try {
                _?.open && _.close();
              } catch {}
            }
          );
        }, []),
        createElement(
          "dialog",
          {
            ref: D,
            role: "dialog",
            className: "csb-delete-dialog",
            "aria-modal": "true",
            "aria-labelledby": "csb-delete-title",
            "aria-describedby": "csb-delete-name csb-delete-description",
            "aria-busy": p || void 0,
            onCancel: (event) => {
              (event.preventDefault(), I.current || j(!1));
            },
            onClose: () => {
              if (!f.current) {
                if (!I.current) j(!1);
                else if (V.current && D.current && !D.current.open)
                  try {
                    D.current.showModal();
                  } catch {}
              }
            },
          },
          createElement(
            "form",
            {
              className: "csb-delete-form",
              onSubmit: async (event) => {
                if ((event.preventDefault(), I.current || f.current || review)) return;
                ((I.current = !0), N(!0), q(null), setNotes([]));
                let s;
                try {
                  s = await m.deleteSession(B.id);
                } catch {
                  s = {
                    ok: !1,
                    message: "deleteFailed",
                  };
                }
                if (s?.ok) {
                  j(!0, s.wasActive, s.alreadyGone, s.leftover);
                  return;
                }
                if (((I.current = !1), !V.current || f.current)) {
                  j(!1);
                  return;
                }
                (N(!1), setNotes(Array.isArray(s?.notes) ? s.notes : []), q(s?.message || "deleteFailed"));
                const h = D.current;
                if (h && !h.open)
                  try {
                    h.showModal();
                  } catch {}
              },
            },
            createElement(
              "h2",
              {
                id: "csb-delete-title",
              },
              createElement("span", { className: "csb-delete-symbol", "aria-hidden": true }, createElement(TrashIcon, { size: 18 })),
              J("deleteTitle"),
            ),
            createElement(
              "p",
              {
                id: "csb-delete-name",
                className: "csb-delete-name",
              },
              createElement("bdi", null, B.title),
              B.title === B.id ? null : createElement("span", { className: "csb-delete-id", dir: "ltr" }, "ID  ", B.id),
            ),
            createElement(
              "p",
              {
                id: "csb-delete-description",
              },
              J("deleteDescription"),
            ),
            X === null
              ? null
              : createElement(
                  "p",
                  {
                    className: "csb-delete-error",
                    role: "alert",
                  },
                  J(X),
                ),
            ...notes.map((key) =>
              createElement("p", { key, className: "csb-delete-error", role: "status" }, J(key)),
            ),
            createElement(
              "div",
              {
                className: "csb-delete-actions",
              },
              createElement(
                "button",
                {
                  ref: te,
                  type: "button",
                  className: "csb-delete-cancel",
                  "aria-disabled": p || void 0,
                  onClick: () => {
                    I.current || j(!1);
                  },
                },
                J("deleteCancel"),
              ),
              createElement(
                "button",
                {
                  type: "submit",
                  className: "csb-delete-confirm",
                  disabled: review,
                  "aria-disabled": p || void 0,
                },
                J(p ? "deletePending" : "deleteConfirm"),
              ),
            ),
          ),
        )
      );
    };
  }
  return {
    createFlagSource,
    createPanelSource,
    createDeleteDialog,
  };
}
