export function renderOverlays({
  isComposing,
  isActiveStatusKind,
  sidebarStatusLabel,
  getSessions,
  createElement,
  doc,
  shortcutKeys,
  CloseIcon,
  PinIcon,
  RecentIcon,
  RenameIcon,
  CopyIcon,
  ArchiveIcon,
  RestoreIcon,
  MoreIcon,
  BranchIcon,
  SessionStatusGlyph,
  TrashIcon,
  collapsed,
  renderSlot,
  translate,
  actions,
  requestSessionRename,
  railOnly,
  activePanelId,
  previewRef,
  previewOpen,
  previewBounds,
  selectMode,
  infoRow,
  infoTimerRef,
  exitRefs,
  scheduleHideInfo,
  closePreview,
  activeSessionId,
  loadingSessions,
  recentRows,
  visibleById,
  deletionState,
  deletionHint,
  pendingDelete,
  menuOwner,
  hasHover,
  hasLegacyMenu,
  menuSession,
  menuRef,
  menuTriggerRef,
  closeMenu,
  beginRename,
  openSession,
  relativeTime,
  fullDate,
}) {
  const menuItem = (e, g, ae, le, Ie, Ve) =>
      createElement(
        "button",
        {
          type: "button",
          role: "menuitem",
          key: e,
          className:
            "csb-menu-item" +
            (Ie ? " csb-menu-item-sep" : "") +
            (e === "delete" ? " csb-menu-item-danger" : ""),
          onClick: () => {
            closeMenu(true);
            Ve();
          },
        },
        createElement(
          "span",
          {
            className: "csb-menu-icon",
          },
          ae,
        ),
        createElement(
          "span",
          {
            className: "csb-menu-label",
          },
          g,
        ),
        le !== null
          ? createElement(
              "span",
              {
                className: "csb-menu-kbd",
              },
              le,
            )
          : null,
      ),
    focusMenuItem = (e) => {
      const g = menuRef.current;
      if (!g) return;
      const ae = Array.from(
        g.querySelectorAll('[role="menuitem"]:not([disabled],[aria-disabled="true"])'),
      ).filter((Ie) => Ie.getClientRects().length && !Ie.closest("[hidden],[inert]"));
      if (ae.length === 0) return;
      let le;
      if (e === "first") le = 0;
      else if (e === "last") le = ae.length - 1;
      else {
        const Ie = ae.indexOf(doc.activeElement);
        le = Ie < 0 ? 0 : (Ie + e + ae.length) % ae.length;
      }
      ae[le].focus();
    },
    onMenuKeyDown = (event) => {
      event.target.closest?.('input,textarea,select,[contenteditable="true"]') ||
        (event.key === "ArrowDown" || event.key === "ArrowUp"
          ? (event.preventDefault(),
            event.stopPropagation(),
            focusMenuItem(event.key === "ArrowDown" ? 1 : -1))
          : (event.key === "Home" || event.key === "End") &&
            (event.preventDefault(),
            event.stopPropagation(),
            focusMenuItem(event.key === "Home" ? "first" : "last")));
    },
    sessionMenu =
      !collapsed && menuSession !== null
        ? createElement(
            "div",
            {
              ref: menuRef,
              key: "menu",
              role: "menu",
              tabIndex: -1,
              "aria-label": menuSession.title,
              "data-csb-menu-owner": menuSession.id,
              className: "csb-menu" + (menuSession.up ? " csb-menu-up" : ""),
              style: {
                left: menuSession.x + "px",
                top: menuSession.y + "px",
                maxHeight: menuSession.maxHeight + "px",
                "--csb-menu-space": Math.max(0, menuSession.x - 8) + "px",
              },
              onKeyDown: onMenuKeyDown,
              onBlur: (e) => {
                menuRef.current?.contains(e.relatedTarget) ||
                  menuTriggerRef.current?.contains(e.relatedTarget) ||
                  closeMenu(false);
              },
            },
            menuSession.archived
              ? null
              : menuItem(
                  "pin",
                  translate(menuSession.pinned ? "unpinConversation" : "pinConversation"),
                  createElement(PinIcon, {
                    size: 16,
                  }),
                  null,
                  false,
                  () => {
                    actions.togglePin(menuSession.id, menuSession.pinned);
                  },
                ),
            menuSession.archived
              ? null
              : menuItem(
                  "rename",
                  translate("rename"),
                  createElement(RenameIcon, {
                    size: 16,
                  }),
                  shortcutKeys.primary + " + " + shortcutKeys.alt + " + G",
                  false,
                  () => {
                    const e = getSessions();
                    e && typeof e.using == "function"
                      ? beginRename({
                          id: menuSession.id,
                          title: menuSession.title,
                        })
                      : typeof requestSessionRename == "function" &&
                        requestSessionRename(menuSession.id, menuSession.title);
                  },
                ),
            menuSession.archived
              ? null
              : menuItem(
                  "fork",
                  translate("forkConversation"),
                  createElement(BranchIcon, {
                    size: 16,
                  }),
                  shortcutKeys.primary + " + " + shortcutKeys.alt + " + F",
                  false,
                  () => {
                    actions.forkSession(menuSession.id);
                  },
                ),
            menuItem(
              "copy",
              translate("copySessionId"),
              createElement(CopyIcon, {
                size: 16,
              }),
              null,
              !menuSession.archived,
              () => {
                actions.copySessionId(menuSession.id);
              },
            ),
            hasLegacyMenu && !menuSession.archived
              ? menuItem(
                  "extensions",
                  translate("extensionActions"),
                  createElement(MoreIcon, {
                    size: 16,
                  }),
                  null,
                  false,
                  () => actions.openExtensionMenu(menuSession, menuTriggerRef.current),
                )
              : null,
            hasHover
              ? createElement(
                  "div",
                  {
                    className: "csb-compat-info",
                    role: "presentation",
                  },
                  renderSlot("sidebar.session.row.hover", {
                    sessionId: menuSession.id,
                  }),
                )
              : null,
            menuSession.archived
              ? menuItem(
                  "unarchive",
                  translate("unarchiveConversation"),
                  createElement(RestoreIcon, {
                    size: 16,
                  }),
                  null,
                  false,
                  () => {
                    actions.unarchiveSession(menuSession.id);
                  },
                )
              : menuItem(
                  "archive",
                  translate("archiveConversation"),
                  createElement(ArchiveIcon, {
                    size: 16,
                  }),
                  shortcutKeys.primary + " + " + shortcutKeys.shift + " + A",
                  false,
                  () => {
                    actions.archiveSession(menuSession.id);
                  },
                ),
            !actions.canDelete(menuSession.id)
              ? null
              : deletionState !== "enabled"
                ? createElement("div", { className: "csb-delete-hint", role: "status" }, deletionHint)
                : menuItem(
                    "delete",
                    translate("deleteSession"),
                    createElement(TrashIcon),
                    null,
                    false,
                    () => {
                      actions.requestDelete(menuSession.id, menuSession.title, menuTriggerRef.current);
                    },
                  ),
          )
        : null,
    Qn = infoRow && visibleById.get(infoRow.id),
    sessionInfo =
      !collapsed && !menuSession && !menuOwner && !selectMode && !pendingDelete && Qn
        ? createElement(
            "div",
            {
              key: "session-info",
              ref: exitRefs.info,
              id: "csb-session-info",
              className: "csb-session-info",
              "data-claude-sidebar-info": infoRow.id,
              role: "tooltip",
              onPointerEnter: () => clearTimeout(infoTimerRef.current),
              onPointerLeave: scheduleHideInfo,
              style: {
                left: infoRow.x + "px",
                top: infoRow.y + "px",
                width: infoRow.width + "px",
              },
            },
            createElement("strong", null, Qn.title),
            createElement(
              "div",
              null,
              createElement("span", null, translate("workspace")),
              createElement("span", null, Qn.workspaceTitle || translate("ungrouped")),
            ),
            createElement(
              "div",
              null,
              createElement("span", null, translate("lastActivity")),
              createElement("span", null, Qn.updatedAt ? fullDate(Qn.updatedAt) : "—"),
            ),
            createElement(
              "div",
              null,
              createElement("span", null, translate("info")),
              createElement(
                "span",
                {
                  "data-csb-state": Qn.statusKind,
                },
                translate(sidebarStatusLabel(Qn.statusKind)),
              ),
            ),
          )
        : null,
    recentPreview =
      railOnly && previewOpen && previewBounds && !pendingDelete
        ? createElement(
            "div",
            {
              key: "csb-v2-recent",
              id: "csb-v2-recent",
              ref: previewRef,
              className: "csb-v2-recent",
              role: "region",
              "aria-label": translate("recentSessions"),
              "data-claude-sidebar-preview": "",
              style: {
                left: previewBounds.x + "px",
                top: previewBounds.y + "px",
                width: previewBounds.width + "px",
              },
              onKeyDown: (event) => {
                event.key === "Escape" &&
                  !isComposing(event) &&
                  (event.preventDefault(), event.stopPropagation(), closePreview(true));
              },
            },
            createElement(
              "div",
              {
                className: "csb-v2-recent-head",
              },
              createElement("strong", null, translate("recentSessions")),
              createElement(
                "button",
                {
                  type: "button",
                  title: translate("closePreview"),
                  "aria-label": translate("closePreview"),
                  onClick: () => closePreview(true),
                },
                createElement(CloseIcon, {
                  size: 14,
                }),
              ),
            ),
            recentRows.length
              ? recentRows.map((e) =>
                  createElement(
                    "button",
                    {
                      type: "button",
                      key: e.id,
                      className:
                        "csb-v2-recent-row" +
                        (e.id === activeSessionId && !activePanelId ? " is-active" : ""),
                      "aria-current": e.id === activeSessionId && !activePanelId ? "page" : undefined,
                      "aria-label": e.title + " — " + translate(sidebarStatusLabel(e.statusKind)),
                      onClick: () => {
                        closePreview();
                        openSession(e.id);
                      },
                    },
                    createElement(
                      "span",
                      {
                        className: "csb-v2-recent-lead" + (e.pinned !== 1 / 0 ? " is-pin" : ""),
                        "aria-hidden": true,
                      },
                      e.pinned !== 1 / 0
                        ? createElement(PinIcon, {
                            size: 13,
                          })
                        : createElement(RecentIcon, {
                            size: 13,
                          }),
                    ),
                    createElement(
                      "span",
                      {
                        className: "csb-v2-recent-text",
                      },
                      createElement("span", null, e.title),
                      e.workspaceTitle && e.workspaceTitle !== e.title
                        ? createElement("small", null, e.workspaceTitle)
                        : null,
                    ),
                    isActiveStatusKind(e.statusKind)
                      ? createElement(SessionStatusGlyph, {
                          kind: e.statusKind,
                          t: translate,
                          margin: false,
                        })
                      : e.updatedAt
                        ? createElement("small", null, relativeTime(e.updatedAt))
                        : null,
                  ),
                )
              : createElement(
                  "div",
                  {
                    className: "csb-empty",
                    role: "status",
                  },
                  translate(loadingSessions ? "loading" : "noSessions"),
                ),
          )
        : null;
  return {
    sessionMenu_private: sessionMenu,
    sessionInfo_private: sessionInfo,
    recentPreview_private: recentPreview,
  };
}
