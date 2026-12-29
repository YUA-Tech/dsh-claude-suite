export function renderNavigation({
  CLAUDE_SPARK_PATH,
  CLAUDE_SPARK_VIEWBOX,
  createElement,
  sharedIcon,
  opticalIcon,
  PlusIcon,
  NewChatIcon,
  SearchIcon,
  RecentIcon,
  MarkIcon,
  renderSlot,
  translate,
  actions,
  railOnly,
  panelsSnapshot,
  previewTriggerRef,
  previewOpen,
  expandButtonRef,
  collapseButtonRef,
  searchText,
  setPendingSearch,
  archiveFilter,
  folds,
  hideInfo,
  togglePreview,
  loadingSessions,
  searchTerm,
  effectiveFilter,
  filteredRows,
  content,
  groups,
  listRef,
  recordScroll,
  listShellRef,
  selectionLayerRef,
  updateScrollEdges,
  cancelSelectionSlide,
  dragOver,
  dropPinned,
  dragLeave,
  navigateList,
  noticeKey,
  noticeText,
  closeMenu,
  newSession,
  switchSidebar,
  renderPanel,
  searchShortcut,
  sectionHeader,
  workspaceBar,
  batchBar,
  renderRow,
  renderGroup,
}) {
  const navigation = railOnly
    ? createElement(
        "div",
        {
          key: "body",
          className: "csb-rail-main",
        },
        createElement(
          "button",
          {
            type: "button",
            className: "csb-rail-mark",
            ref: expandButtonRef,
            "aria-label": translate("expand"),
            "aria-expanded": false,
            onClick: () => {
              switchSidebar("after-expand");
            },
          },
          createElement(MarkIcon, {
            size: 19,
            collapsed: true,
          }),
          createElement(
            "span",
            {
              className: "csb-rail-badge",
            },
            renderSlot("sidebar.toggle.badge", {}),
          ),
        ),
        createElement(
          "button",
          {
            type: "button",
            className: "csb-rail-btn",
            title: translate("newSession"),
            "aria-label": translate("newSession"),
            onClick: newSession,
          },
          sharedIcon("new", NewChatIcon, 18),
        ),
        createElement(
          "button",
          {
            type: "button",
            className: "csb-rail-btn",
            title: translate("searchPlaceholder"),
            "aria-label": translate("searchPlaceholder"),
            "aria-keyshortcuts": searchShortcut?.aria,
            onClick: () => {
              setPendingSearch(true);
              actions.toggleSidebar();
            },
          },
          sharedIcon("search", SearchIcon, 18),
        ),
        panelsSnapshot.length > 0
          ? createElement("div", {
              className: "csb-rail-divider",
              "aria-hidden": true,
            })
          : null,
        panelsSnapshot.map((e) => renderPanel(e, 18, "rail")),
        createElement(
          "button",
          {
            type: "button",
            className: "csb-rail-btn csb-v2-preview-trigger",
            ref: previewTriggerRef,
            title: translate("recentSessions"),
            "aria-label": translate("recentSessions"),
            "aria-expanded": previewOpen,
            "aria-controls": previewOpen ? "csb-v2-recent" : undefined,
            onClick: togglePreview,
          },
          createElement(RecentIcon, {
            size: 18,
          }),
        ),
        createElement("div", {
          key: "spacer",
          className: "csb-rail-spacer",
        }),
      )
    : createElement(
        "div",
        {
          key: "body",
          className: "csb-main",
        },
        createElement(
          "div",
          {
            className: "csb-head",
          },
          createElement(
            "div",
            {
              className: "csb-brand-id",
            },
            createElement(
              "span",
              {
                className: "csb-brand-spark",
                "aria-hidden": "true",
              },
              createElement(
                "svg",
                {
                  width: 20,
                  height: 20,
                  viewBox: CLAUDE_SPARK_VIEWBOX,
                  "aria-hidden": true,
                  focusable: "false",
                  style: {
                    display: "block",
                    flex: "none",
                  },
                },
                createElement("path", {
                  d: CLAUDE_SPARK_PATH,
                  fill: "currentColor",
                }),
              ),
            ),
            createElement(
              "span",
              {
                className: "csb-brand",
              },
              renderSlot(
                "sidebar.brand.name",
                {},
                {
                  fallback: translate("appName"),
                },
              ),
            ),
          ),
          createElement(
            "button",
            {
              type: "button",
              className: "csb-mark",
              ref: collapseButtonRef,
              title: translate("collapse"),
              "aria-label": translate("collapse"),
              "aria-expanded": true,
              onClick: () => {
                switchSidebar("after-collapse");
              },
            },
            createElement(MarkIcon, {
              size: 18,
              collapsed: false,
            }),
          ),
        ),
        createElement(
          "button",
          {
            type: "button",
            className: "csb-new",
            onClick: newSession,
          },
          sharedIcon("new", NewChatIcon, 16),
          createElement(
            "span",
            {
              className: "csb-new-label",
            },
            translate("newSession"),
          ),
        ),
        panelsSnapshot.length > 0
          ? createElement(
              "div",
              {
                className: "csb-nav-panels",
                role: "navigation",
                "aria-label": translate("appName"),
              },
              panelsSnapshot.map((e) => renderPanel(e, 17, "nav")),
            )
          : null,
        sectionHeader,
        workspaceBar,
        batchBar,
        createElement(
          "div",
          {
            className: "csb-v2-list-shell",
            ref: listShellRef,
          },
          createElement(
            "div",
            {
              ref: listRef,
              className: "csb-list",
              role: "list",
              "aria-label": translate("sessionsLabel"),
              onKeyDown: navigateList,
              onScroll: (e) => {
                e.target === listRef.current &&
                  (closeMenu(false), hideInfo(), cancelSelectionSlide(), updateScrollEdges(), recordScroll());
              },
              onDragOver: dragOver,
              onDrop: dropPinned,
              onDragLeave: dragLeave,
            },
            loadingSessions
              ? createElement(
                  "div",
                  {
                    className: "csb-skeletons",
                    role: "status",
                    "aria-label": translate("loading"),
                  },
                  [0, 1, 2].map((e) =>
                    createElement(
                      "div",
                      {
                        key: e,
                        className: "csb-skeleton-row",
                      },
                      createElement("div", {
                        className: "csb-skeleton-line",
                      }),
                      createElement("div", {
                        className: "csb-skeleton-line csb-skeleton-short",
                      }),
                    ),
                  ),
                )
              : filteredRows.length === 0 && !groups.some((e) => e.workspace)
                ? searchText !== "" || effectiveFilter !== "all" || archiveFilter === "only"
                  ? createElement(
                      "div",
                      {
                        className: "csb-empty",
                        role: "status",
                        "aria-live": "polite",
                      },
                      content?.status === "searchBusy" ? null : translate("noResults"),
                    )
                  : createElement(
                      "div",
                      {
                        className: "csb-empty-state",
                      },
                      createElement(
                        "span",
                        {
                          className: "csb-empty-mark",
                          "aria-hidden": true,
                        },
                        createElement(MarkIcon, {
                          size: 26,
                        }),
                      ),
                      createElement(
                        "div",
                        {
                          className: "csb-empty-title",
                        },
                        translate("noSessions"),
                      ),
                      createElement(
                        "button",
                        {
                          type: "button",
                          className: "csb-empty-btn",
                          onClick: newSession,
                        },
                        createElement(PlusIcon, {
                          size: 14,
                        }),
                        createElement("span", null, translate("newSession")),
                      ),
                    )
                : groups.flatMap((e) =>
                    e.items.length === 0 && !e.workspace
                      ? []
                      : [
                          e.label ? renderGroup(e) : null,
                          ...(e.project && !searchTerm && folds.has(e.id)
                            ? []
                            : e.items.map((g) => renderRow(g, e))),
                        ],
                  ),
            content?.status === "searchMore"
              ? createElement("button", { type: "button", className: "csb-empty-btn", onClick: content.more }, translate("searchMore"))
              : content?.status && createElement("div", { className: "csb-notice", role: "status" }, translate(content.status)),
            noticeText !== null
              ? createElement(
                  "div",
                  {
                    className: "csb-notice",
                    role: "status",
                  },
                  noticeKey === "sessionIdCopied"
                    ? createElement(
                        "span",
                        {
                          className: "csb-v3-copy-success",
                          "aria-hidden": true,
                        },
                        opticalIcon(["m5 12 4.5 4.5L19 7"], 14, "check"),
                      )
                    : null,
                  noticeText,
                )
              : null,
            createElement("div", {
              ref: selectionLayerRef,
              className: "csb-v2-active-layer",
              hidden: true,
              "aria-hidden": true,
            }),
          ),
        ),
      );
  return navigation;
}
