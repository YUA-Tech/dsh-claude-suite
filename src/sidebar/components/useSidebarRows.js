export function useSidebarRows({
  compareSidebarRows,
  asMs,
  projectUsageRow,
  buildWorkspaceRows,
  mergePinOrder,
  resolveSidebarStatus,
  sessionPassesArchiveFilter,
  sidebarSessionTitle,
  visibleSidebarSession,
  workspaceKey,
  React,
  usageStore,
  createElement,
  translate,
  railOnly,
  sessionsSnapshot,
  sidebarStatus,
  workspaceItems,
  workspacePhase,
  archivedIds,
  pinnedIds,
  previewOpen,
  searchText,
  contentHits,
  view,
  orderBy,
  archiveFilter,
  manualOrder,
  workspaceOrder,
  setWorkspaceOrder,
  workspaceFilter,
  folds,
  now,
}) {
  const activeSessionId = React.useMemo(() => {
    if (!sessionsSnapshot?.ids) return null;
    for (const id of sessionsSnapshot.ids) {
      const session = sessionsSnapshot.byId[id];
      if (!(session?.retainedBy?.mainView > 0)) continue;
      let current = id;
      const seen = new Set();
      while (!seen.has(current)) {
        seen.add(current);
        const row = sessionsSnapshot.byId[current];
        if (row?.origin !== "side" && row?.origin !== "subagent") break;
        if (!row.parentId || !Object.hasOwn(sessionsSnapshot.byId, row.parentId)) break;
        current = row.parentId;
      }
      return current;
    }
    return null;
  }, [sessionsSnapshot]);
  React.useEffect(() => {
    // A list that is still loading is not an empty account: keep the last
    // published rows so the usage heatmap is not rebuilt from nothing.
    if (!sessionsSnapshot || (sessionsSnapshot.phase !== undefined && sessionsSnapshot.phase !== "ready"))
      return;
    const usageRows = [];
    for (const id of sessionsSnapshot?.ids || []) {
      const session = sessionsSnapshot.byId[id];
      visibleSidebarSession(session, id, activeSessionId) &&
        !session.blank &&
        usageRows.push(projectUsageRow(session, id));
    }
    usageStore.publishRows(usageRows);
  }, [sessionsSnapshot, activeSessionId]);
  React.useEffect(
    () => () => {
      usageStore.publishRows([]);
    },
    [],
  );
  const loadingSessions =
      !sessionsSnapshot || (sessionsSnapshot.phase !== undefined && sessionsSnapshot.phase !== "ready"),
    searchTerm = searchText.trim().toLowerCase(),
    highlightMatch = (text) => {
      if (searchTerm === "") return text;
      const lowercase = text.toLowerCase();
      if (lowercase.length !== text.length) return text;
      const parts = [];
      let cursor = 0;
      for (;;) {
        const matchIndex = lowercase.indexOf(searchTerm, cursor);
        if (matchIndex < 0) {
          parts.push(text.slice(cursor));
          break;
        }
        matchIndex > cursor && parts.push(text.slice(cursor, matchIndex));
        parts.push(
          createElement(
            "mark",
            {
              key: matchIndex,
            },
            text.slice(matchIndex, matchIndex + searchTerm.length),
          ),
        );
        cursor = matchIndex + searchTerm.length;
      }
      return parts.length === 1 && typeof parts[0] == "string"
        ? parts[0]
        : createElement("span", null, parts);
    },
    archivedSet = React.useMemo(() => new Set(archivedIds || []), [archivedIds]),
    pinRank = React.useMemo(() => {
      const ranks = new Map();
      mergePinOrder(pinnedIds, workspaceOrder).forEach((id, index) => ranks.set(id, index));
      return ranks;
    }, [pinnedIds, workspaceOrder]);
  React.useEffect(() => {
    if (
      loadingSessions ||
      (workspacePhase !== undefined && workspacePhase !== "ready") ||
      !Array.isArray(pinnedIds)
    )
      return;
    const pinned = new Set(pinnedIds);
    setWorkspaceOrder((previous) => {
      const remaining = previous.filter((id) => pinned.has(id));
      return remaining.length === previous.length ? previous : remaining;
    });
  }, [pinnedIds, loadingSessions, workspacePhase]);
  const workspaceBySession = React.useMemo(() => {
      const index = new Map();
      for (const workspace of workspaceItems || [])
        for (const sessionId of workspace.sessionIds || []) index.set(sessionId, workspace);
      return index;
    }, [workspaceItems]),
    workspaceByKey = React.useMemo(() => {
      const index = new Map();
      for (const workspace of workspaceItems || []) {
        const key = workspaceKey(workspace);
        key !== "ungrouped" &&
          index.set(key, {
            workspace,
            label: workspace.title || workspace.path || key.slice(10),
          });
      }
      return index;
    }, [workspaceItems]),
    effectiveFilter =
      workspaceFilter === "all" || workspaceFilter === "ungrouped" || workspaceByKey.has(workspaceFilter)
        ? workspaceFilter
        : "all",
    orderedIds = React.useMemo(() => {
      const ids = new Set(manualOrder);
      if (view !== "flat")
        for (const workspace of workspaceItems || [])
          for (const id of workspace.sessionIds || []) ids.add(id);
      for (const sessionId of sessionsSnapshot?.ids || []) ids.add(sessionId);
      return [...ids];
    }, [view, manualOrder, workspaceItems, sessionsSnapshot?.ids]),
    { filteredRows, counts } = React.useMemo(() => {
      const counts = { hide: 0, show: 0, only: 0 };
      if (!sessionsSnapshot?.ids) return { filteredRows: [], counts };
      const rows = [],
        manualRanks = orderBy === "manual" ? new Map(orderedIds.map((id, index) => [id, index])) : null;
      for (const id of sessionsSnapshot.ids) {
        const session = sessionsSnapshot.byId[id];
        if (!visibleSidebarSession(session, id, activeSessionId)) continue;
        const archived = archivedSet.has(id);
        const workspace = workspaceBySession.get(id),
          workspaceTitle = workspace && typeof workspace.title == "string" ? workspace.title : "",
          projectKey = workspaceKey(workspace);
        if (effectiveFilter !== "all" && projectKey !== effectiveFilter) continue;
        const title = sidebarSessionTitle(session, translate),
          match = contentHits?.get(id),
          directory = session.projectionValues?.workingDirectory;
        if (
          searchTerm !== "" &&
          !match &&
          ![title, session.cwd, typeof directory === "string" ? directory : "", workspaceTitle, workspace?.path, id].join(" ")
            .toLowerCase()
            .includes(searchTerm)
        )
          continue;
        counts.show++;
        counts[archived ? "only" : "hide"]++;
        if (!sessionPassesArchiveFilter(archived, archiveFilter)) continue;
        const status = resolveSidebarStatus(session, sidebarStatus, id, archived),
          rank = pinRank.get(id);
        rows.push({
          id,
          title,
          workspaceTitle,
          projectKey,
          excerpt: match?.field !== "title" && typeof match?.snippet === "string" ? match.snippet : "",
          blank: session.blank === true,
          running: status.running || session.running === true,
          statusKind: status.kind,
          isArchived: archived,
          isPinned: !archived && rank !== undefined,
          updatedAt: session.blank === true && !archived ? 0 : asMs(session.updatedAt),
          pinned: !archived && rank !== undefined ? rank : Number.POSITIVE_INFINITY,
        });
      }
      return { filteredRows: rows.sort((a, b) => compareSidebarRows(a, b, manualRanks)), counts };
    }, [
      contentHits,
      sessionsSnapshot,
      archivedSet,
      pinRank,
      workspaceBySession,
      activeSessionId,
      searchTerm,
      archiveFilter,
      effectiveFilter,
      translate,
      sidebarStatus,
      orderBy,
      orderedIds,
    ]),
    recentRows = React.useMemo(() => {
      if (!railOnly || !previewOpen) return [];
      const recent = [];
      for (const id of sessionsSnapshot?.ids || []) {
        const session = sessionsSnapshot.byId[id];
        if (!visibleSidebarSession(session, id, activeSessionId) || archivedSet.has(id)) continue;
        const workspace = workspaceBySession.get(id),
          title = sidebarSessionTitle(session, translate),
          status = resolveSidebarStatus(session, sidebarStatus, id, false);
        recent.push({
          id,
          title,
          workspaceTitle: workspace?.title || "",
          running: status.running,
          statusKind: status.kind,
          blank: session.blank === true,
          updatedAt: session.blank === true ? 0 : asMs(session.updatedAt),
          pinned: pinRank.get(id) ?? 1 / 0,
        });
      }
      return recent.sort((a, b) => compareSidebarRows(a, b)).slice(0, 8);
    }, [
      railOnly,
      previewOpen,
      sessionsSnapshot,
      activeSessionId,
      archivedSet,
      workspaceBySession,
      pinRank,
      translate,
      sidebarStatus,
    ]),
    groups = React.useMemo(() => {
      const date = new Date(now);
      date.setHours(0, 0, 0, 0);
      const todayStart = date.getTime(),
        weekStart = now - 7 * 864e5,
        pinned = [],
        today = [],
        week = [],
        older = [],
        archived = [];
      for (let index = 0; index < filteredRows.length; index++) {
        const row = filteredRows[index];
        if (row.isArchived) {
          archived.push(row);
          continue;
        }
        if (row.isPinned) {
          pinned.push(row);
          continue;
        }
        const timestamp = row.updatedAt || 0;
        timestamp <= 0 || timestamp >= todayStart
          ? today.push(row)
          : timestamp >= weekStart
            ? week.push(row)
            : older.push(row);
      }
      if (view === "projects" || view === "tree") {
        const byProject = new Map();
        for (const row of filteredRows) {
          if (row.isPinned) continue;
          let projectRows = byProject.get(row.projectKey);
          if (!projectRows) {
            projectRows = [];
            byProject.set(row.projectKey, projectRows);
          }
          projectRows.push(row);
        }
        const projects = [
          ...workspaceByKey,
          [
            "ungrouped",
            {
              label: translate("ungrouped"),
            },
          ],
        ]
          .filter(
            ([key, { workspace: workspace }]) =>
              byProject.has(key) ||
              (workspace &&
                !searchTerm &&
                archiveFilter !== "only" &&
                (effectiveFilter === "all" || effectiveFilter === key)),
          )
          .map(([key, { label: projectLabel, workspace: projectWorkspace }]) => ({
            id: "project:" + key,
            label: projectLabel,
            project: true,
            workspace: projectWorkspace,
            items: byProject.get(key) || [],
          }));
        return [
          {
            id: "pinned",
            label: translate("groupPinned"),
            items: pinned,
          },
          ...buildWorkspaceRows(projects, searchTerm ? new Set() : folds, view === "tree"),
        ];
      }
      return view === "flat"
        ? [
            {
              id: "pinned",
              label: translate("groupPinned"),
              items: pinned,
            },
            {
              id: "flat",
              label: "",
              items: filteredRows.filter((ht) => !ht.isPinned && !ht.isArchived),
            },
            {
              id: "archived",
              label: translate("groupArchived"),
              items: archived,
            },
          ]
        : [
            {
              id: "pinned",
              label: translate("groupPinned"),
              items: pinned,
            },
            {
              id: "today",
              label: translate("groupToday"),
              items: today,
            },
            {
              id: "week",
              label: translate("groupWeek"),
              items: week,
            },
            {
              id: "older",
              label: translate("groupOlder"),
              items: older,
            },
            {
              id: "archived",
              label: translate("groupArchived"),
              items: archived,
            },
          ];
    }, [
      filteredRows,
      translate,
      now,
      view,
      workspaceByKey,
      searchTerm,
      archiveFilter,
      effectiveFilter,
      folds,
    ]),
    visibleRows = React.useMemo(
      () => groups.flatMap((e) => (e.project && !searchTerm && folds.has(e.id) ? [] : e.items)),
      [groups, searchTerm, folds],
    ),
    visibleById = React.useMemo(() => {
      const indexById = new Map();
      for (let index = 0; index < visibleRows.length; index++)
        indexById.set(visibleRows[index].id, visibleRows[index]);
      return indexById;
    }, [visibleRows]);
  return {
    activeSessionId_private: activeSessionId,
    loadingSessions_private: loadingSessions,
    searchTerm_private: searchTerm,
    highlightMatch_private: highlightMatch,
    archivedSet_private: archivedSet,
    workspaceByKey_private: workspaceByKey,
    effectiveFilter_private: effectiveFilter,
    orderedIds_private: orderedIds,
    filteredRows_private: filteredRows,
    counts_private: counts,
    recentRows_private: recentRows,
    groups_private: groups,
    visibleRows_private: visibleRows,
    visibleById_private: visibleById,
  };
}
