export function createRowRenderers({
  isComposing,
  isActiveStatusKind,
  sidebarStatusLabel,
  createElement,
  glyph,
  PlusIcon,
  FolderIcon,
  PinIcon,
  ProjectFolderIcon,
  ProjectChevron,
  ArchiveIcon,
  RestoreIcon,
  GripIcon,
  MoreIcon,
  SessionStatusGlyph,
  collapsed,
  renderSlot,
  translate,
  actions,
  activePanelId,
  workspaceOrder,
  setWorkspaceOrder,
  folds,
  setFolds,
  selectMode,
  selection,
  setBatchRequest,
  batchBusy,
  rename,
  setRename,
  renameInputRef,
  manualDragRef,
  dragIdRef,
  dragStateRef,
  dropTarget,
  setDropTarget,
  infoRow,
  infoPanelRef,
  hideInfo,
  scheduleHideInfo,
  scheduleInfo,
  activeSessionId,
  searchTerm,
  highlightMatch,
  toggleSelection,
  canReorder,
  manualReorder,
  reorderSession,
  reorderPin,
  cancelDrag,
  beginDrag,
  pendingDelete,
  menuOwner,
  hasLeading,
  hasTrailing,
  menuSession,
  closeMenu,
  beginRename,
  focusRow,
  cancelRename,
  submitRename,
  sessionMenuKey,
  workspaceMenuKey,
  openRowMenu,
  openWorkspaceMenu,
  newWorkspaceSession,
  openSession,
  relativeTime,
  fullDate,
}) {
  const renderRow = (row, group) => {
      const inProject = !!group.project,
        editing = rename !== null && rename.id === row.id,
        archived = row.isArchived === true,
        updatedAt = row.updatedAt,
        statusKind = row.statusKind,
        hasStatus = !archived && !row.blank && isActiveStatusKind(statusKind),
        active = row.id === activeSessionId && !activePanelId,
        menuOpen =
          menuOwner === sessionMenuKey(row.id) || (menuSession !== null && menuSession.id === row.id),
        manualDrag = manualReorder && !row.isPinned && !archived && !row.blank,
        dropSide = dropTarget?.id === row.id ? (dropTarget.after ? "after" : "before") : undefined,
        handleManualDrop = (event) => {
          if (!manualDrag || manualDragRef.current?.group !== group.id || manualDragRef.current.id === row.id)
            return false;
          event.preventDefault();
          const bounds = event.currentTarget.getBoundingClientRect(),
            jt = event.clientY > bounds.top + bounds.height / 2;
          return (
            event.type === "drop"
              ? (reorderSession(manualDragRef.current.id, row.id, jt),
                (manualDragRef.current = null),
                setDropTarget(null))
              : (event.dataTransfer && (event.dataTransfer.dropEffect = "move"),
                setDropTarget((na) =>
                  na?.id === row.id && na.after === jt
                    ? na
                    : {
                        id: row.id,
                        after: jt,
                      },
                )),
            true
          );
        };
      return createElement(
        "div",
        {
          key: row.id,
          role: "listitem",
          className: "csb-listitem",
          "data-csb-row": row.id,
          "data-csb-pinned": row.isPinned ? "" : undefined,
          "data-csb-drop": dropSide,
          style: group.depth
            ? {
                "--csb-workspace-depth": Math.min(4, group.depth),
              }
            : undefined,
          onDragOver:
            row.isPinned && canReorder
              ? (event) => {
                  if (dragStateRef.current || !dragIdRef.current || dragIdRef.current === row.id) return;
                  event.preventDefault();
                  event.dataTransfer && (event.dataTransfer.dropEffect = "move");
                  const bounds = event.currentTarget.getBoundingClientRect(),
                    jt = event.clientY > bounds.top + bounds.height / 2;
                  setDropTarget((na) =>
                    na?.id === row.id && na.after === jt
                      ? na
                      : {
                          id: row.id,
                          after: jt,
                        },
                  );
                }
              : manualDrag
                ? handleManualDrop
                : undefined,
          onDrop:
            row.isPinned && canReorder
              ? (event) => {
                  if (dragStateRef.current || !dragIdRef.current) return;
                  event.preventDefault();
                  event.stopPropagation?.();
                  const bounds = event.currentTarget.getBoundingClientRect();
                  reorderPin(dragIdRef.current, row.id, event.clientY > bounds.top + bounds.height / 2);
                  cancelDrag();
                }
              : manualDrag
                ? handleManualDrop
                : undefined,
        },
        createElement(
          "div",
          {
            key: "row",
            role: "group",
            "data-csb-menu-open": !editing && !selectMode && menuOpen ? "" : undefined,
            className:
              "csb-row" +
              (active ? " is-active" : "") +
              (editing ? " is-renaming" : "") +
              (archived ? " is-archived" : "") +
              (selectMode ? " is-selecting" : "") +
              (selection.has(row.id) ? " is-selected" : "") +
              (inProject ? " is-in-project" : ""),
            onClick: editing
              ? undefined
              : (ge) => {
                  ge.target.closest?.(
                    'button,input,select,a,[role="button"],.csb-row-leading,.csb-row-trailing',
                  ) || (selectMode ? row.blank || toggleSelection(row.id) : archived || openSession(row.id));
                },
            onContextMenu:
              editing || selectMode
                ? undefined
                : (event) => {
                    if (event.target.closest?.("input, a, .csb-row-leading, .csb-row-trailing")) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const xt = event.currentTarget.querySelector('.csb-row-text[role="button"]');
                    xt &&
                      openRowMenu(
                        xt,
                        row,
                        false,
                        event.clientX || event.clientY
                          ? {
                              x: event.clientX,
                              y: event.clientY,
                            }
                          : undefined,
                      );
                  },
            onPointerEnter: (ge) => {
              ge.pointerType === "mouse" &&
                !editing &&
                !menuSession &&
                !menuOwner &&
                !selectMode &&
                !dragIdRef.current &&
                scheduleInfo(ge.currentTarget, row.id);
            },
            onPointerLeave: scheduleHideInfo,
          },
          selectMode
            ? createElement("input", {
                className: "csb-select-check",
                type: "checkbox",
                checked: selection.has(row.id),
                disabled: row.blank || batchBusy,
                "aria-label": translate("selectSessions") + " — " + row.title,
                onChange: () => toggleSelection(row.id),
                onClick: (ge) => ge.stopPropagation(),
              })
            : null,
          !editing && ((row.isPinned && canReorder) || manualDrag)
            ? createElement(
                "button",
                {
                  type: "button",
                  className: "csb-grip",
                  draggable: true,
                  title:
                    translate(row.isPinned ? "dragPin" : "dragSession") +
                    " · " +
                    translate(row.isPinned ? "pinLocal" : "sessionOrderLocal"),
                  "aria-label": translate(row.isPinned ? "dragPin" : "dragSession") + " — " + row.title,
                  onClick: (ge) => ge.stopPropagation(),
                  onDragStart: (ge) => {
                    if (row.isPinned) {
                      beginDrag(ge, row.id);
                      return;
                    }
                    ge.dataTransfer &&
                      (hideInfo(),
                      (manualDragRef.current = {
                        id: row.id,
                        group: group.id,
                      }),
                      ge.dataTransfer.setData("text/plain", row.id),
                      (ge.dataTransfer.effectAllowed = "move"));
                  },
                  onDragEnd: () => {
                    manualDragRef.current = null;
                    setDropTarget(null);
                    row.isPinned && cancelDrag();
                  },
                  onKeyDown: (event) => {
                    if (!event.altKey || (event.key !== "ArrowUp" && event.key !== "ArrowDown")) return;
                    event.preventDefault();
                    event.stopPropagation();
                    const xt = group.items.filter((na) => !na.blank && !na.isArchived).map((na) => na.id),
                      jt = xt[xt.indexOf(row.id) + (event.key === "ArrowUp" ? -1 : 1)];
                    jt &&
                      ((row.isPinned ? reorderPin : reorderSession)(row.id, jt, event.key === "ArrowDown"),
                      focusRow(row.id, ".csb-grip"));
                  },
                },
                createElement(GripIcon, {
                  size: 12,
                }),
              )
            : null,
          hasLeading && !editing && !archived && !row.blank && !hasStatus && !selectMode
            ? createElement(
                "span",
                {
                  className: "csb-row-leading",
                },
                renderSlot("sidebar.session.row.leading", {
                  sessionId: row.id,
                }),
              )
            : null,
          createElement(
            "span",
            {
              className: "csb-row-text",
              role: editing || selectMode ? undefined : "button",
              tabIndex: editing || selectMode ? undefined : 0,
              "aria-current": active ? "page" : undefined,
              "aria-disabled": archived && !selectMode ? "true" : undefined,
              "aria-label":
                editing || selectMode
                  ? undefined
                  : row.title + (hasStatus ? " — " + translate(sidebarStatusLabel(statusKind)) : ""),
              "aria-describedby":
                infoRow?.id === row.id && !menuSession && !selectMode && !collapsed && !pendingDelete
                  ? "csb-session-info"
                  : undefined,
              onFocus: (ge) => {
                !editing &&
                  !selectMode &&
                  !menuSession &&
                  !menuOwner &&
                  scheduleInfo(ge.currentTarget.closest(".csb-row"), row.id);
              },
              onBlur: (ge) => {
                infoPanelRef.current?.contains(ge.relatedTarget) || hideInfo();
              },
              onClick:
                editing || selectMode
                  ? undefined
                  : (ge) => {
                      ge.target.closest?.(".csb-row-leading") ||
                        (ge.stopPropagation(), hideInfo(), archived || openSession(row.id));
                    },
              onKeyDown: (event) => {
                if (!(event.target !== event.currentTarget || isComposing(event) || editing || selectMode)) {
                  if (event.key === "ContextMenu" || (event.key === "F10" && event.shiftKey)) {
                    event.preventDefault();
                    event.stopPropagation();
                    openRowMenu(event.currentTarget, row, true);
                    return;
                  }
                  if (event.key === "F2" && !archived && actions.canRenameSession(row.id)) {
                    event.preventDefault();
                    event.stopPropagation();
                    beginRename(row);
                    return;
                  }
                  archived ||
                    ((event.key === "Enter" || event.key === " ") &&
                      (event.preventDefault(), event.stopPropagation(), hideInfo(), openSession(row.id)));
                }
              },
            },
            createElement(
              "span",
              {
                className: "csb-row-line",
              },
              editing
                ? createElement("input", {
                    ref: renameInputRef,
                    className: "csb-rename-input",
                    type: "text",
                    value: rename.value,
                    maxLength: 200,
                    spellCheck: false,
                    autoComplete: "off",
                    "aria-label": translate("rename") + " — " + row.title,
                    "aria-invalid": rename.error !== null ? "true" : undefined,
                    title: translate("renameHint"),
                    onClick: (ge) => {
                      ge.stopPropagation();
                    },
                    onChange: (ge) =>
                      setRename((xt) =>
                        xt && xt.id === row.id && !xt.busy
                          ? {
                              ...xt,
                              value: ge.target.value,
                              error: null,
                            }
                          : xt,
                      ),
                    onKeyDown: (event) => {
                      event.stopPropagation();
                      !isComposing(event) &&
                        (event.key === "Enter"
                          ? (event.preventDefault(), submitRename())
                          : event.key === "Escape" && (event.preventDefault(), cancelRename(true)));
                    },
                    onBlur: () => {
                      rename && !rename.busy && cancelRename();
                    },
                  })
                : createElement(
                    "span",
                    {
                      className: "csb-row-title",
                    },
                    highlightMatch(row.title),
                  ),
              !editing && hasStatus
                ? createElement(SessionStatusGlyph, {
                    kind: statusKind,
                    t: translate,
                  })
                : null,
            ),
            hasStatus && !editing && selectMode
              ? createElement(
                  "span",
                  {
                    className: "csb-sr-only",
                  },
                  translate(sidebarStatusLabel(statusKind)),
                )
              : null,
            !editing && row.excerpt
              ? createElement("span", { className: "csb-row-sub", title: row.excerpt },
                  createElement("span", { className: "csb-row-sub-name" }, highlightMatch(row.excerpt)))
              : !editing && !inProject && row.workspaceTitle !== "" && row.workspaceTitle !== row.title
              ? createElement(
                  "span",
                  {
                    className: "csb-row-sub",
                  },
                  createElement(FolderIcon, {
                    size: 12,
                  }),
                  createElement(
                    "span",
                    {
                      className: "csb-row-sub-name",
                    },
                    row.workspaceTitle,
                  ),
                )
              : null,
          ),
          editing || selectMode
            ? null
            : createElement(
                "span",
                {
                  className: "csb-v2-tail",
                },
                createElement(
                  "span",
                  {
                    className: "csb-v2-status",
                  },
                  updatedAt > 0
                    ? createElement(
                        "span",
                        {
                          className: "csb-row-time",
                          title: fullDate(updatedAt),
                          "aria-hidden": true,
                        },
                        relativeTime(updatedAt),
                      )
                    : null,
                  row.isPinned
                    ? createElement(
                        "span",
                        {
                          className: "csb-pin-static",
                          title: translate("pinConversation"),
                          "aria-hidden": true,
                        },
                        createElement(PinIcon, {
                          size: 14,
                        }),
                      )
                    : null,
                ),
                hasTrailing && !editing && !selectMode && !row.blank
                  ? createElement(
                      "span",
                      {
                        className: "csb-row-trailing",
                      },
                      renderSlot("sidebar.session.row.trailing", {
                        sessionId: row.id,
                      }),
                    )
                  : null,
                createElement(
                  "span",
                  {
                    className: "csb-row-actions",
                  },
                  createElement(
                    "button",
                    {
                      type: "button",
                      className: "csb-row-btn",
                      "data-csb-menu-btn": "true",
                      "data-context-menu-trigger": "",
                      title: translate("moreActions"),
                      "aria-label": translate("moreActions") + " — " + row.title,
                      "aria-haspopup": "menu",
                      "aria-expanded": menuOpen,
                      onClick: (ge) => {
                        if ((ge.stopPropagation(), menuSession !== null && menuSession.id === row.id)) {
                          closeMenu(false);
                          return;
                        }
                        openRowMenu(ge.currentTarget, row, ge.detail === 0);
                      },
                    },
                    createElement(MoreIcon, {
                      size: 16,
                    }),
                  ),
                  createElement(
                    "button",
                    {
                      type: "button",
                      className: "csb-row-btn",
                      title: translate(archived ? "unarchiveConversation" : "archiveConversation"),
                      "aria-label":
                        translate(archived ? "unarchiveConversation" : "archiveConversation") +
                        " — " +
                        row.title,
                      onClick: async (ge) => {
                        ge.stopPropagation();
                        (await actions.runNativeSessionAction(
                          row.id,
                          row.title,
                          "session.archive/archive",
                        )) || (archived ? actions.unarchiveSession(row.id) : actions.archiveSession(row.id));
                      },
                    },
                    createElement(archived ? RestoreIcon : ArchiveIcon, {
                      size: 16,
                    }),
                  ),
                  archived
                    ? null
                    : createElement(
                        "button",
                        {
                          type: "button",
                          className: "csb-row-btn csb-row-btn-pin" + (row.isPinned ? " is-on" : ""),
                          title: translate(row.isPinned ? "unpinConversation" : "pinConversation"),
                          "aria-label":
                            translate(row.isPinned ? "unpinConversation" : "pinConversation") +
                            " — " +
                            row.title,
                          "aria-pressed": row.isPinned,
                          onClick: (ge) => {
                            ge.stopPropagation();
                            actions.togglePin(row.id, row.isPinned);
                          },
                        },
                        createElement(PinIcon, {
                          size: 16,
                        }),
                      ),
                ),
              ),
        ),
      );
    },
    renderGroup = (group) => {
      const workspace = group.workspace,
        workspaceId = workspace?.workspaceId ?? workspace?.id,
        expanded = !!searchTerm || !folds.has(group.id),
        showWorkspaceMenu = (event, trigger) => {
          !workspaceId ||
            batchBusy ||
            selectMode ||
            (event.preventDefault(),
            event.stopPropagation(),
            openWorkspaceMenu(
              trigger,
              group,
              event.clientX || event.clientY
                ? {
                    x: event.clientX,
                    y: event.clientY,
                  }
                : undefined,
            ));
        };
      return createElement(
        "div",
        {
          key: "g-" + group.id,
          className: "csb-group" + (group.project ? " is-project-group" : ""),
          "data-csb-group-tools":
            group.project || (group.id === "pinned" && workspaceOrder.length > 0 && canReorder)
              ? ""
              : undefined,
          "data-csb-motion-key": "group:" + group.id,
          "data-csb-workspace-menu-open":
            workspaceId && menuOwner === workspaceMenuKey(workspaceId) ? "" : undefined,
          style: group.depth
            ? {
                "--csb-workspace-depth": Math.min(4, group.depth),
              }
            : undefined,
          role: "presentation",
          onContextMenu: workspaceId
            ? (Ve) => {
                const lt = Ve.currentTarget.querySelector(".csb-project-toggle");
                lt && showWorkspaceMenu(Ve, lt);
              }
            : undefined,
        },
        group.project
          ? createElement(
              "button",
              {
                type: "button",
                className: "csb-project-toggle",
                disabled: batchBusy,
                "aria-expanded": expanded,
                title: workspace?.path || translate(expanded ? "hideGroup" : "showGroup"),
                onKeyDown: (Ve) => {
                  (Ve.key === "ContextMenu" || (Ve.key === "F10" && Ve.shiftKey)) &&
                    showWorkspaceMenu(Ve, Ve.currentTarget);
                },
                onClick: () => {
                  searchTerm ||
                    (hideInfo(),
                    setBatchRequest(null),
                    setFolds((Ve) => {
                      const lt = new Set(Ve);
                      return (lt.has(group.id) ? lt.delete(group.id) : lt.add(group.id), lt);
                    }));
                },
              },
              createElement(ProjectChevron, {
                open: expanded,
              }),
              createElement(ProjectFolderIcon, {
                size: 15,
                open: expanded,
              }),
              createElement("span", null, group.label),
            )
          : group.label,
        createElement(
          "span",
          {
            className: "csb-group-count",
          },
          String(group.items.length),
        ),
        workspaceId && !selectMode
          ? createElement(
              "span",
              {
                className: "csb-workspace-actions",
              },
              createElement(
                "button",
                {
                  type: "button",
                  className: "csb-row-btn",
                  disabled: batchBusy,
                  "data-context-menu-trigger": "",
                  "data-csb-workspace-menu": workspaceId,
                  "aria-haspopup": "menu",
                  "aria-expanded": menuOwner === workspaceMenuKey(workspaceId),
                  title: translate("moreActions"),
                  "aria-label": translate("moreActions") + " — " + group.label,
                  onClick: (Ve) => openWorkspaceMenu(Ve.currentTarget, group),
                },
                createElement(MoreIcon, {
                  size: 15,
                }),
              ),
              createElement(
                "button",
                {
                  type: "button",
                  className: "csb-row-btn",
                  disabled: batchBusy,
                  title: translate("newSession"),
                  "aria-label": translate("newSession") + " — " + group.label,
                  onClick: () => newWorkspaceSession(workspaceId),
                },
                createElement(PlusIcon, {
                  size: 15,
                }),
              ),
            )
          : null,
        group.id === "pinned" && workspaceOrder.length > 0 && canReorder
          ? createElement(
              "button",
              {
                type: "button",
                className: "csb-pin-reset",
                title: translate("resetPinOrder"),
                "aria-label": translate("resetPinOrder"),
                onClick: () => setWorkspaceOrder([]),
              },
              glyph("history", 12, "reset"),
            )
          : null,
      );
    };
  return { renderRow_private: renderRow, renderGroup_private: renderGroup };
}
