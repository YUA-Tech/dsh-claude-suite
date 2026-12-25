export function renderSidebarFooter({
  createElement,
  railOnly,
  archivedSet,
  showArchived,
  batchBusy,
  saveScroll,
  setArchiveFilter,
  ArchiveIcon,
  translate,
  notice,
  exitRefs,
  renderSlot,
}) {
  const footer = createElement(
    "div",
    {
      key: "foot",
      className: "csb-foot",
    },
    !railOnly && archivedSet.size > 0
      ? createElement(
          "button",
          {
            type: "button",
            className: "csb-archive-toggle" + (showArchived ? " is-on" : ""),
            "aria-pressed": showArchived,
            disabled: batchBusy,
            onClick: () => {
              saveScroll(true);
              setArchiveFilter((e) => (e === "hide" ? "show" : "hide"));
            },
          },
          createElement(ArchiveIcon, {
            size: 15,
          }),
          createElement(
            "span",
            {
              className: "csb-archive-label",
            },
            translate(showArchived ? "hideArchived" : "showArchived"),
          ),
          createElement(
            "span",
            {
              className: "csb-archive-count",
            },
            String(archivedSet.size),
          ),
        )
      : null,
    notice !== null
      ? createElement(
          "div",
          {
            className: "csb-notice",
            ref: exitRefs.notice,
            role: "status",
          },
          notice,
        )
      : null,
    createElement(
      "div",
      {
        className: "csb-footer-actions",
      },
      renderSlot("sidebar.footer.action", {
        wide: !railOnly,
      }),
    ),
    createElement(
      "div",
      {
        className: "csb-settings",
      },
      renderSlot("sidebar.settings", {
        wide: !railOnly,
      }),
    ),
  );
  return footer;
}
