// The rail's leading controls, kept in a leaf module so the markup contract can
// be unit-tested without mounting the whole sidebar. Everything it needs is
// passed in: it owns no state, reads only the platform attribute and the
// sidebar face, and reports through `actions`.
export function createLeadingControls({
  createElement,
  doc,
  env,
  MarkIcon,
  PlusIcon,
}) {
  return function LeadingControls({ t, actions, useSidebarFace }) {
    const face = useSidebarFace((state) => state),
      isDarwin =
        doc.documentElement.getAttribute("data-platform") === "darwin";
    if (face === "expanded" || (face === "rail" && !isDarwin)) return null;
    const children = [];
    if (face === "drawer")
      children.push(
        createElement(
          "button",
          {
            type: "button",
            className: "csb-leading-btn",
            "data-csb-drawer-toggle": "",
            title: t("expand"),
            "aria-label": t("expand"),
            "aria-expanded": false,
            onClick: () => {
              actions.toggleSidebar();
              env.requestAnimationFrame?.(() =>
                doc
                  .querySelector(
                    "[data-sidebar-drawer]:not([data-sidebar-collapsed]) .csb-mark",
                  )
                  ?.focus({ preventScroll: true }),
              );
            },
          },
          createElement(MarkIcon, { size: 18, collapsed: true }),
        ),
      );
    if (isDarwin)
      children.push(
        createElement(
          "button",
          {
            type: "button",
            className: "csb-leading-btn",
            title: t("newSession"),
            "aria-label": t("newSession"),
            onClick: () => {
              actions.newSession();
            },
          },
          createElement(PlusIcon, { size: 16 }),
        ),
      );
    return createElement("div", { className: "csb-leading" }, ...children);
  };
}
