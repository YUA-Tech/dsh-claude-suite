// Observe readiness even when the host cancels before settling it.
export async function withWorkspaceMenu(service, target, signal, select) {
  if (signal.aborted) return null;
  const menu = service.resolve(target);
  let cancel;
  try {
    const cancelled = new Promise(resolve => {
      cancel = () => resolve(false);
      signal.addEventListener("abort", cancel, { once: true });
      if (signal.aborted) cancel();
    });
    const ready = Promise.resolve(menu.ready).then(() => true);
    if (!(await Promise.race([ready, cancelled])) || signal.aborted) return null;
    return select(menu);
  } finally {
    signal.removeEventListener("abort", cancel);
    menu.dispose();
  }
}

export default function initSidebar(
  actionsModule,
  localeModule,
  storageModule,
  iconsModule,
  componentsModule,
  dialogsModule,
) {
  const {
      createSidebarActions,
      SIDEBAR_WORKSPACE_MENU,
    } = actionsModule,
    {
      SIDEBAR_EN,
      SIDEBAR_NS,
      SIDEBAR_ZH,
    } = localeModule,
    { createSidebarIcons } = iconsModule,
    { EMPTY_SESSION_STATUS } = storageModule,
    { createSidebarComponents } = componentsModule,
    {
      createDeleteDialog,
      createFlagSource,
      createPanelSource,
    } = dialogsModule;
  function createSidebarFallbackBoundary(
    doc,
    {
      env: p,
      actions: N,
      getSessions: X,
      SidebarComponent: q,
      initialError: j = null,
    },
  ) {
    const createElement = doc.createElement,
      _ = () => {
        const a = String(
          p?.document?.documentElement?.lang || p?.navigator?.language || "",
        ).toLowerCase();
        return !a || a.startsWith("zh");
      };
    function s() {
      try {
        const a = X?.();
        return a
          ? (typeof a.values == "function"
              ? [...a.values()]
              : Array.isArray(a)
                ? a
                : []
            )
              .filter((r) => r && typeof r.id == "string" && r.id)
              .slice(0, 20)
              .map((r) => ({
                id: r.id,
                title:
                  typeof r.displayTitle == "string" && r.displayTitle.trim()
                    ? r.displayTitle.trim()
                    : r.id.slice(0, 12),
              }))
          : [];
      } catch {
        return [];
      }
    }
    function h(a) {
      const v = _(),
        r = s();
      return createElement(
        "nav",
        {
          className: "csb csb-fallback",
          "data-csb-fallback": "1",
          "aria-label": v
            ? "会话侧栏（安全回退）"
            : "Session sidebar (safe fallback)",
          style: {
            display: "flex",
            flexDirection: "column",
            gap: "8px",
            padding: "12px 10px",
            height: "100%",
            boxSizing: "border-box",
            color: "var(--dsw-alias-label-primary)",
            background:
              "var(--dsw-specific-sidebar-fill, var(--dsw-alias-bg-layer-1))",
          },
        },
        createElement(
          "div",
          {
            style: {
              fontSize: "12px",
              fontWeight: 600,
              color: "var(--dsw-alias-label-secondary)",
            },
          },
          v ? "侧栏已安全回退" : "Sidebar safe fallback",
        ),
        createElement(
          "div",
          {
            style: {
              display: "flex",
              gap: "6px",
              flexWrap: "wrap",
            },
          },
          createElement(
            "button",
            {
              type: "button",
              "data-csb-fallback-new": "1",
              onClick: () => {
                try {
                  (N?.newSession ?? N?.createSession)?.call(N);
                } catch {}
              },
              style: {
                flex: "1 1 auto",
                padding: "6px 10px",
                borderRadius: "8px",
                border: "1px solid var(--claude-edge-hairline)",
                background: "var(--claude-solid-pill, transparent)",
                color: "inherit",
                cursor: "pointer",
                fontSize: "12px",
              },
            },
            v ? "新会话" : "New session",
          ),
          typeof a == "function"
            ? createElement(
                "button",
                {
                  type: "button",
                  "data-csb-fallback-retry": "1",
                  onClick: a,
                  style: {
                    padding: "6px 10px",
                    borderRadius: "8px",
                    border: "1px solid var(--claude-edge-hairline)",
                    background: "transparent",
                    color: "inherit",
                    cursor: "pointer",
                    fontSize: "12px",
                  },
                },
                v ? "重试" : "Retry",
              )
            : null,
        ),
        r.length
          ? createElement(
              "div",
              {
                style: {
                  display: "flex",
                  flexDirection: "column",
                  gap: "2px",
                  overflowY: "auto",
                  flex: "1 1 auto",
                },
              },
              ...r.map((z) =>
                createElement(
                  "button",
                  {
                    key: z.id,
                    type: "button",
                    "data-csb-fallback-session": z.id,
                    onClick: () => {
                      try {
                        N?.openSession?.(z.id);
                      } catch {}
                    },
                    style: {
                      textAlign: "left",
                      padding: "6px 8px",
                      borderRadius: "7px",
                      border: "0",
                      background: "transparent",
                      color: "inherit",
                      cursor: "pointer",
                      fontSize: "12.5px",
                      overflow: "hidden",
                      textOverflow: "ellipsis",
                      whiteSpace: "nowrap",
                    },
                  },
                  z.title,
                ),
              ),
            )
          : null,
      );
    }
    return !q || j || typeof doc.Component != "function"
      ? function (v) {
          if (!q || j) return h(null);
          try {
            return createElement(q, v);
          } catch (error) {
            try {
              p?.console?.warn?.(
                "[claude-suite:sidebar] render failed, using fallback",
                error,
              );
            } catch {}
            return h(null);
          }
        }
      : class extends doc.Component {
          constructor(v) {
            (super(v),
              (this.state = {
                failed: !1,
                error: null,
              }),
              (this.retry = () =>
                this.setState({
                  failed: !1,
                  error: null,
                })));
          }
          static getDerivedStateFromError(error) {
            return {
              failed: !0,
              error,
            };
          }
          componentDidCatch(v) {
            try {
              p?.console?.warn?.(
                "[claude-suite:sidebar] render failed, using fallback",
                v,
              );
            } catch {}
          }
          render() {
            return this.state.failed ? h(this.retry) : createElement(q, this.props);
          }
        };
  }
  function installCodexSidebar(host, React, services) {
    const slots = host.slots;
    if (typeof slots?.register !== "function") return;
    // Never claim a single-owner slot already provided by the native plugin.
    try {
      if (slots.entriesOfSlot?.("sidebar")?.length) return;
    } catch { /* older slot registries cannot enumerate a single slot */ }
    const warn = (error) => services.env?.console?.warn?.("[claude-suite:sidebar] degraded", error);
    try {
      if (host.layout && host.locale && typeof slots.subscribe === "function" &&
          typeof slots.entriesOfSlot === "function") return installFullSidebar(host,React,services);
    } catch (error) { warn(error); }
    const workspace = host.uiWorkspace;
    const invoke = (method, ...args) => {
      try { Promise.resolve(workspace[method](...args)).catch(warn); } catch (error) { warn(error); }
    };
    const Safe = createSidebarFallbackBoundary(React, {
      env: services.env,
      getSessions: () => host.get?.("sessions") ?? host.sessions,
      actions: { newSession: () => invoke("startSession"), openSession: id => invoke("openSession",id) }
    });
    return slots.register({name:"sidebar"},Safe);
  }

  function installFullSidebar(
    f,
    p,
    {
      env: N,
      cse: X,
      domBus: q,
      media: j,
      usageStore: G,
      cssCompute: _ = null,
      spatial: s = null,
      stream: h = null,
    },
  ) {
    const a = () => {
      try {
        return typeof f.get == "function" ? f.get("sessions") : f.sessions;
      } catch {
        return;
      }
    };
    f.effect(
      () =>
        f.locale.register(SIDEBAR_NS, {
          en: SIDEBAR_EN,
          zh: SIDEBAR_ZH,
        }),
      "claude-suite-sidebar: dictionaries",
    );
    const v = createFlagSource(EMPTY_SESSION_STATUS);
    let r;
    try {
      r = f.inject(["uiSession", "uiSession.sessionStatus"], (T) => {
        T.effect(() => {
          const sessionStatus = T.uiSession.sessionStatus;
          if (
            typeof sessionStatus?.getSnapshot != "function" ||
            typeof sessionStatus?.subscribe != "function"
          )
            return;
          let Te = !0;
          const $e = () => {
            if (Te)
              try {
                const snapshot = sessionStatus.getSnapshot(),
                  de = new Map(),
                  ne = v.getSnapshot();
                if (snapshot && typeof snapshot.entries == "function")
                  for (const [$, ze] of snapshot.entries())
                    !ze ||
                      typeof ze != "object" ||
                      de.set($, {
                        running:
                          typeof ze.running == "boolean" ? ze.running : void 0,
                        pendingInteraction:
                          ze.pendingInteraction &&
                          typeof ze.pendingInteraction == "object"
                            ? {
                                kind: ze.pendingInteraction.kind,
                              }
                            : null,
                        completionUnread: ze.completionUnread === !0,
                        completionFailed: ze.completionFailed === !0,
                      });
                if (de.size === ne.size) {
                  let $ = !0;
                  for (const [ze, at] of de) {
                    const Re = ne.get(ze);
                    if (
                      !Re ||
                      Re.running !== at.running ||
                      !!Re.pendingInteraction != !!at.pendingInteraction ||
                      Re.pendingInteraction?.kind !==
                        at.pendingInteraction?.kind ||
                      Re.completionUnread !== at.completionUnread ||
                      Re.completionFailed !== at.completionFailed
                    ) {
                      $ = !1;
                      break;
                    }
                  }
                  if ($) return;
                }
                v.set(de);
              } catch {
                v.set(EMPTY_SESSION_STATUS);
              }
          };
          let et;
          try {
            ((et = sessionStatus.subscribe($e)), $e());
          } catch {
            v.set(EMPTY_SESSION_STATUS);
          }
          return () => {
            Te = !1;
            try {
              typeof et == "function" && et();
            } catch (error) {
              console.warn("[claude-suite] status unsubscribe failed", error);
            } finally {
              v.set(EMPTY_SESSION_STATUS);
            }
          };
        }, "claude-suite-sidebar: optional session status");
      });
    } catch {
      v.set(EMPTY_SESSION_STATUS);
    }
    const z = createPanelSource(f),
      Y = createFlagSource("expanded"),
      H = createFlagSource(null),
      K = createFlagSource(null),
      deletionStatus = createFlagSource("checking"),
      b = createFlagSource(null),
      u = createSidebarActions({
        cse: X,
        ctx: f,
        env: N,
        getSessions: a,
        noticeSource: H,
        deleteSource: K,
        sidebarFaceSource: Y,
        deletionStatus,
      }),
      t = createSidebarIcons(p),
      o = createDeleteDialog(p, t.TrashIcon);
    let y = null,
      x = () => null,
      L = null;
    try {
      const T = createSidebarComponents(p, {
        env: N,
        cse: X,
        domBus: q,
        media: j,
        cssCompute: _,
        spatial: s,
        stream: h,
        usageStore: G,
        getSessions: a,
        deleteSource: K,
        workspaceRequest: b,
        icons: t,
        DeleteSessionDialog: o,
      });
      ((y = T.CodexSidebar), (x = T.LeadingControls));
    } catch (error) {
      L = error;
      try {
        N?.console?.warn?.(
          "[claude-suite:sidebar] init failed, using fallback",
          error,
        );
      } catch {}
    }
    const l = createSidebarFallbackBoundary(p, {
        env: N,
        actions: u,
        getSessions: a,
        SidebarComponent: y,
        initialError: L,
      }),
      c = (T) => {
        const xe = T && T.detail;
        typeof xe == "string" && xe && u.openSession(xe);
      };
    const optional = (setup, fallback) => {
      try { return setup(); } catch (error) {
        N.console?.warn?.("[claude-suite:sidebar] optional integration unavailable",error);
        return fallback;
      }
    };
    const d = (T) => ({
        getSnapshot: () => f.slots.entriesOfSlot(T).length > 0,
        subscribe: (xe) => f.slots.subscribe(T, xe),
      }),
      A = {
        leading: d("sidebar.session.row.leading"),
        trailing: d("sidebar.session.row.trailing"),
        hover: d("sidebar.session.row.hover"),
        menu: d("sidebar.workspaces.session.menu.item"),
        directory: d("sidebar.workspaces.directoryFlow"),
      },
      registerMain = () => f.slots.register(
        {
          name: "sidebar",
          locale: SIDEBAR_NS,
          children: {
            "sidebar.settings": {
              kind: "single",
              scope: "root",
            },
            "sidebar.panellist": {
              kind: "list",
              scope: "root",
            },
            "sidebar.footer.action": {
              kind: "list",
              scope: "root",
            },
            "sidebar.toggle.badge": {
              kind: "single",
              scope: "root",
            },
            "sidebar.session.row.leading": {
              kind: "list",
              scope: "root",
              inline: !0,
            },
            "sidebar.session.row.trailing": {
              kind: "list",
              scope: "root",
              inline: !0,
            },
            "sidebar.brand.name": {
              kind: "single",
              scope: "root",
            },
            "sidebar.session.row.hover": {
              kind: "list",
              scope: "root",
            },
            "sidebar.workspaces.header.action": { kind: "list", scope: "root" },
            "sidebar.workspaces.directoryFlow": {
              kind: "single",
              scope: "root",
            },
          },
          inject: () => ({
            actions: u,
            hooks: {
              panels: z,
              listNotice: H,
              sidebarStatus: v,
              rowLeading: A.leading,
              rowTrailing: A.trailing,
              rowHover: A.hover,
              legacyMenu: A.menu,
              workspaceDirectory: A.directory,
            },
          }),
        },
        l,
      ),
      R = (() => {
        try { return registerMain(); } catch (error) { r?.dispose?.(); throw error; }
      })(),
      Z = optional(() => f.slots.register(
        {
          name: "shell.leading",
          id: "codex-sidebar-leading",
          locale: SIDEBAR_NS,
          inject: () => ({
            actions: u,
            hooks: {
              sidebarFace: Y,
            },
          }),
        },
        x,
      ), () => {}),
      fe = optional(() => f.inject(["contextMenus"], (T) => {
        const xe = f.locale.bind(SIDEBAR_NS),
          Te = "claudeSuite.deleteSession";
        T.slots.inject("contextMenu.icon", () =>
          T.slots.register(
            {
              name: "contextMenu.icon",
              key: Te,
            },
            t.TrashIcon,
          ),
        );
        const contextMenus = T.contextMenus,
          et = (de, ne) => {
            if (b.getSnapshot()) return;
            const $ = [
              ...N.document.querySelectorAll("[data-csb-workspace-menu]"),
            ].find(
              (ze) =>
                ze.getAttribute("data-csb-workspace-menu") === ne.workspaceId,
            );
            b.set({
              ...ne,
              action: de,
              trigger: $,
            });
          },
          Qe = async (de, ne) => {
            const $ = {
                kind: "workspace",
                value: de,
              },
              ze = (Ke) =>
                Ke.source
                  .getSnapshot()
                  .find((Pe) => Pe.id === "open-in-app.workspace/reveal");
            if (!de.path || typeof contextMenus.resolve != "function") return null;
            return withWorkspaceMenu(contextMenus, $, ne, (at) => {
              const Ke = ze(at);
              return Ke
                ? {
                    ...Ke,
                    id: "reveal",
                    failureLabel: xe("actionFailed"),
                    run: async () => {
                      const Pe = contextMenus.resolve($);
                      try {
                        await Pe.ready;
                        const se = ze(Pe);
                        if (!se || se.disabled)
                          throw new Error("Workspace reveal unavailable");
                        Pe.select(se.id);
                      } finally {
                        Pe.dispose();
                      }
                    },
                  }
                : null;
            });
          };
        (T.effect(
          () =>
            contextMenus.register({
              id: "claude-suite-workspace-actions",
              target: SIDEBAR_WORKSPACE_MENU,
              order: 100,
              observe: ({ workspaceId: de }) =>
                [
                  u.workspaceAccess(de, "workspace/rename"),
                  u.workspaceAccess(de, "workspace/delete"),
                ].filter(Boolean),
              resolve: async (de, ne) => {
                const $ = [];
                u.canWorkspace(de.workspaceId, "workspace/rename", "rename") &&
                  $.push({
                    id: "rename",
                    label: xe("renameWorkspace"),
                    icon: {
                      key: "workspace.rename",
                    },
                    run: () => et("rename", de),
                  });
                const ze = await Qe(de, ne);
                if (ne.aborted) return [];
                return (
                  ze && $.push(ze),
                  u.canWorkspace(
                    de.workspaceId,
                    "workspace/delete",
                    "delete",
                  ) &&
                    $.push({
                      id: "delete",
                      label: xe("removeWorkspace"),
                      icon: {
                        key: "workspace.delete",
                      },
                      danger: !0,
                      separatorBefore: $.length > 0,
                      run: () => et("delete", de),
                    }),
                  $
                );
              },
            }),
          "claude-suite: workspace row menu",
        ),
          T.effect(
            () =>
              T.contextMenus.register({
                id: "claude-suite-delete-session",
                target: "session",
                order: 700,
                observe: (de) => [deletionStatus, u.deleteAccess(de.sessionId)].filter(Boolean),
                resolve: (de) =>
                  N.__DSH_SESSION_DELETE__ || deletionStatus.getSnapshot() !== "enabled" || !u.canDelete(de.sessionId)
                    ? []
                    : [
                        {
                          id: "delete",
                          label: xe("deleteSession"),
                          icon: {
                            key: Te,
                          },
                          danger: !0,
                          afterContent: !0,
                          separatorBefore: !0,
                          run: () => {
                            const activeElement = N.document.activeElement,
                              $ = [
                                ...N.document.querySelectorAll(
                                  "[data-csb-row]",
                                ),
                              ].find(
                                (at) =>
                                  at.getAttribute("data-csb-row") ===
                                  de.sessionId,
                              ),
                              ze = $?.contains(activeElement)
                                ? activeElement
                                : $?.querySelector("[data-csb-menu-btn]");
                            u.requestDelete(de.sessionId, de.displayTitle, ze);
                          },
                        },
                      ],
              }),
            "claude-suite: native session delete",
          ));
      }), null);
    const lifetime = new AbortController();
    const checkDeletion = async () => {
      const status = await u.probeDeletion(lifetime.signal);
      if (!lifetime.signal.aborted) deletionStatus.set(status);
    };
    const retryUnavailable = () => {
      if (deletionStatus.getSnapshot() !== "unavailable") return;
      deletionStatus.set("checking");
      void checkDeletion();
    };
    void checkDeletion();
    N.addEventListener?.("online", retryUnavailable);
    N.addEventListener?.("csb-open-session", c);
    return () => {
      for (const release of [
        () => lifetime.abort(),
        () => N.removeEventListener?.("online", retryUnavailable),
        () => N.removeEventListener?.("csb-open-session", c),
        () => fe?.dispose?.(), Z, R, () => r?.dispose?.(),
      ]) optional(() => release?.());
    };
  }
  return {
    createSidebarFallbackBoundary,
    installCodexSidebar,
  };
}
