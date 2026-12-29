export default function initActions(commonModule, sidebarMenuOpeners) {
  const {
      composeAbortSignal,
      copyText,
      hasOwn,
    } = commonModule,
    SIDEBAR_WORKSPACE_MENU = "claudeSuiteWorkspace",
    batchMethods = Object.freeze({
      pin: "pinSession",
      unpin: "unpinSession",
      archive: "archiveSession",
      restore: "unarchiveSession",
    }),
    failureMessages = Object.freeze({
      "child-lookup-failed": "deleteLookupFailed",
      "session-running": "deleteRunning",
      "session-open": "deleteInUse",
      "writer-held": "deleteInUse",
      "file-in-use": "deleteFileInUse",
      busy: "deleteBusy",
      "session-changed": "deleteChanged",
      "activity-check-failed": "deleteCheckFailed",
      "unsupported-artifact": "deleteUnsupported",
      partial: "deletePartial",
      denied: "deleteDenied",
      cancelled: "deleteTimeout",
      timeout: "deleteTimeout",
    });
  const UNSUPPORTED_DETAIL = Object.freeze({
    links: "deleteUnsupportedLinks",
    location: "deleteUnsupportedLocation",
    path: "deleteUnsupportedPath",
  });
  function deleteFailureMessage(reason, kinds, detail) {
    if (reason === "unsupported-artifact" && typeof detail == "string" && hasOwn(UNSUPPORTED_DETAIL, detail))
      return UNSUPPORTED_DETAIL[detail];
    if (reason === "session-active") {
      const te = Array.isArray(kinds) ? kinds : null;
      return te?.includes("turn")
        ? "deleteRunning"
        : te?.includes("job")
          ? "deleteJob"
          : te?.includes("schedule")
            ? "deleteSchedule"
            : "deleteActive";
    }
    return typeof reason == "string" && hasOwn(failureMessages, reason) ? failureMessages[reason] : "deleteFailed";
  }
  function createSidebarActions({
    cse,
    ctx,
    env,
    getSessions,
    noticeSource,
    deleteSource,
    deletionStatus,
    sidebarFaceSource,
  }) {
    function sendDeleteRequest(payload, signal) {
      const transport = env.__DSH_TRANSPORT__;
      const route = "api/claude-suite/session-delete";
      const init = {
        method: "POST",
        headers: {
          "content-type": "application/json",
        },
        body: JSON.stringify(payload),
        signal,
      };
      if (typeof transport?.fetch !== "function") {
        init.mode = "same-origin";
        init.redirect = "error";
      }
      const send =
        typeof transport?.fetch === "function"
          ? () => transport.fetch(route, init)
          : () =>
              (env.fetch ?? globalThis.fetch).call(
                env,
                new URL(route, doc.baseURI).href,
                init,
              );
      return send();
    }
    async function probeDeletion(parentSignal) {
      const {signal, dispose} = composeAbortSignal(parentSignal, 5000);
      try {
        return await commonModule.withTimeout((async () => {
          const response = await sendDeleteRequest({operation:"capabilities"}, signal);
          if (!response.ok) return "unavailable";
          const data = await response.json();
          return data?.permanentDelete === true ? "enabled" :
            data?.permanentDelete === false ? "archive-only" : "unavailable";
        })(), 5000, "Deletion capability timeout");
      } catch {
        return "unavailable";
      } finally { dispose(); }
    }
    let lastDeleteFailure = null;
    const doc = env.document,
      deleteAccess = (a) => {
        try {
          return ctx
            .get?.("remoteAccess")
            ?.source("session", a, "sessionDelete/delete");
        } catch {
          return;
        }
      },
      canDelete = (a) => {
        try {
          return ctx.get?.("remoteAccess") ? deleteAccess(a)?.getSnapshot() === !0 : !0;
        } catch {
          return !1;
        }
      },
      clearPanel = () => {
        ctx.layout.selectPanel(null);
      },
      archiveService = () => {
        try {
          const a = ctx.get?.("workspaces");
          if (typeof a?.archiveSession == "function") return a;
        } catch {}
        try {
          if (typeof ctx.workspaces?.archiveSession == "function")
            return ctx.workspaces;
        } catch {}
        try {
          if (typeof ctx.uiWorkspace?.workspaces?.archiveSession == "function")
            return ctx.uiWorkspace.workspaces;
        } catch {}
      },
      service = (a) => {
        try {
          return ctx.get?.(a) ?? ctx[a];
        } catch {
          return;
        }
      },
      workspaceAccess = (a, v) => {
        try {
          return service("remoteAccess")?.source("workspace", a, v);
        } catch {
          return;
        }
      },
      actions = {
        probeDeletion, deletionStatus,
        deleteAccess,
        canDelete,
        workspaceAccess,
        canWorkspace: (a, v, r) => {
          try {
            return (
              typeof service(r === "startSession" ? "uiWorkspace" : "workspaces")?.[
                r
              ] == "function" &&
              (service("remoteAccess") === void 0 || workspaceAccess(a, v)?.getSnapshot() === !0)
            );
          } catch {
            return !1;
          }
        },
        canRenameSession: (a) => {
          try {
            const v = service("remoteAccess");
            return (
              !v ||
              v.source("session", a, "session/rename").getSnapshot() === !0
            );
          } catch {
            return !1;
          }
        },
        canAddWorkspace: () => typeof service("workspaces")?.create == "function",
        canPickWorkspace: () =>
          typeof service("uiWorkspace")?.pickDirectory == "function",
        pickWorkspacePath: () => service("uiWorkspace").pickDirectory(),
        createWorkspace: (a) =>
          service("workspaces").create({
            path: a,
          }),
        renameWorkspace: (a, v) => service("workspaces").rename(a, v),
        removeWorkspace: (a) => service("workspaces").delete(a),
        contextMenuSource: () => service("contextMenus")?.opener,
        shortcutService: () => service("shortcuts"),
        runNativeSessionAction: async (a, v, r) => {
          const z = service("contextMenus");
          if (typeof z?.resolve != "function") return !1;
          let Y;
          try {
            ((Y = z.resolve({
              kind: "session",
              value: {
                sessionId: a,
                displayTitle: v,
              },
            })),
              await Y.ready);
            const H = Y.source.getSnapshot().find((K) => K.id === r);
            return H
              ? (H.disabled || Y.select(H.id), !0)
              : z.registeredKinds?.getSnapshot?.().includes("session") === !0;
          } catch {
            return !1;
          } finally {
            Y?.dispose();
          }
        },
        openNativeMenu: (a, v, r, z) => {
          if (!v?.isConnected) return !1;
          try {
            const Y = service("contextMenus");
            if (
              typeof Y?.open != "function" ||
              Y.registeredKinds?.getSnapshot?.().includes(a.kind) === !1
            )
              return !1;
            if (
              r &&
              Y.opener?.getSnapshot?.() === r &&
              typeof Y.close == "function"
            )
              return (Y.close(), !0);
            v.focus({
              preventScroll: !0,
            });
            const bounds = v.getBoundingClientRect();
            sidebarMenuOpeners.set(doc, {
              button: v,
              rect: bounds,
              point: z,
              at: env.performance?.now?.() ?? 0,
            });
            const options =
              r && typeof Y.opener?.getSnapshot === "function"
                ? {
                    opener: r,
                    button: r,
                  }
                : undefined;
            Y.open(
              a,
              z ?? {
                x: bounds.left,
                y: bounds.bottom,
              },
              options,
            );
            return true;
          } catch (error) {
            return (
              console.warn("[claude-suite] native menu unavailable:", error),
              !1
            );
          }
        },
        openExtensionMenu: (a, v) => {
          const r = {
            kind: "session",
            value: {
              sessionId: a.id,
              displayTitle: a.title,
            },
          };
          actions.openNativeMenu(r, v) || noticeSource.set("actionFailed");
        },
        requestDelete: (a, v, r) => {
          typeof a != "string" ||
            !a ||
            !canDelete(a) ||
            (deletionStatus && deletionStatus.getSnapshot() !== "enabled") ||
            deleteSource.getSnapshot() ||
            deleteSource.set({
              id: a,
              title: v || a,
              trigger: r,
            });
        },
        finishDelete: (a, v, r, gone, leftover) => {
          if ((deleteSource.set(null), v)) {
            const z = getSessions();
            ((typeof r == "boolean"
              ? r
              : (z?.retainInfo?.(a.id)?.getSnapshot?.()?.retainedBy?.mainView ??
                  0) > 0) && actions.newSession(),
              noticeSource.set(gone ? "deleteGone" : leftover ? "deleteSuccessLeftover" : "deleteSuccess"));
          }
          (cse?.frames?.sidebar ?? env).requestAnimationFrame?.(() => {
            if (
              doc.activeElement &&
              doc.activeElement !== doc.body &&
              doc.activeElement !== a.trigger
            )
              return;
            (!v && a.trigger?.isConnected
              ? a.trigger
              : doc.querySelector(
                  'nav.csb .csb-new, [data-slot="sidebar"] [data-sidebar-toggle], [data-sidebar-opener]',
                )
            )?.focus({
              preventScroll: !0,
            });
          });
        },
        deleteSession: async (sessionId) => {
          if (deletionStatus && deletionStatus.getSnapshot() !== "enabled")
            return {ok:false, message:"deleteUnsupported"};
          if (!canDelete(sessionId))
            return {
              ok: false,
              message: "deleteDenied",
            };
          const { signal, dispose } = composeAbortSignal(null, 30000);
          let sessions;
          try {
            sessions = getSessions();
          } catch {}
          const timeoutMessage = "Session deletion response timed out";
          try {
            const outcome = await commonModule.withTimeout(
              (async () => {
                const response = await sendDeleteRequest({sessionId}, signal);
                if (signal?.aborted || [401, 403, 404, 405, 501].includes(response.status)) {
                  try { Promise.resolve(response.body?.cancel()).catch(() => {}); } catch {}
                }
                if (signal?.aborted) return { ok: false, message: "deleteTimeout" };
                if (response.status === 401 || response.status === 403) {
                  return {
                    ok: false,
                    message: "deleteDenied",
                  };
                }
                if ([404, 405, 501].includes(response.status)) {
                  return {
                    ok: false,
                    message: "deleteUnavailable",
                  };
                }
                const result = await response.json();
                return response.ok && result?.ok === true
                  ? result
                  : {
                      ok: false,
                      message: deleteFailureMessage(
                        result?.reason,
                        result?.kinds,
                        result?.detail,
                      ),
                      // The server closed an idle session before it failed.
                      closed: result?.closed === true,
                      removedChildIds: result?.removedChildIds,
                      child: typeof result?.child == "string" ? result.child : undefined,
                    };
              })(),
              30000,
              timeoutMessage,
            );
            if (signal?.aborted)
              return {
                ok: false,
                message: "deleteTimeout",
              };
            let wasActive = false;
            try {
              wasActive =
                (sessions?.retainInfo?.(sessionId)?.getSnapshot?.()?.retainedBy
                  ?.mainView ?? 0) > 0;
            } catch {}
            const removedIds = new Set(Array.isArray(outcome.removedChildIds)
              ? outcome.removedChildIds.filter(id => typeof id === "string" && id)
              : []);
            if (outcome.ok) removedIds.add(sessionId);
            for (const id of removedIds) {
              try {
                env.dispatchEvent?.(new env.CustomEvent("claude-suite:session-removed", { detail: { id } }));
              } catch {}
            }
            if (!outcome.ok) {
              // Never leave the person staring at a closed session after a failed delete.
              const notes = [];
              if (outcome.child) notes.push("deleteChild");
              if (outcome.closed) {
                notes.push("deleteClosedNote");
                if (wasActive) actions.openSession(sessionId);
              }
              return notes.length ? { ...outcome, notes } : outcome;
            }
            try {
              sessions?.handleSessionRemoved?.(sessionId);
            } catch (error) {
              console.warn(
                "[claude-suite] session removal bookkeeping failed:",
                error,
              );
            }
            return {
              ...outcome,
              wasActive,
              leftover: Number(outcome.leftover) || 0,
            };
          } catch (error) {
            return {
              ok: false,
              message:
                signal?.aborted || error?.message === timeoutMessage
                  ? "deleteTimeout"
                  : "deleteFailed",
            };
          } finally {
            dispose();
            void Promise.resolve()
              .then(() => sessions?.refresh?.())
              .catch(() => {});
          }
        },
        newSession: (a, v) => {
          try {
            (clearPanel(),
              Promise.resolve(ctx.uiWorkspace.startSession(a, v)).catch((r) => {
                (console.warn("[claude-suite] new session failed:", r),
                  noticeSource.set("actionFailed"));
              }));
          } catch (error) {
            (console.warn("[claude-suite] new session failed:", error),
              noticeSource.set("actionFailed"));
          }
        },
        openSession: (a) => {
          try {
            (clearPanel(),
              Promise.resolve(ctx.uiWorkspace.openSession(a)).catch((v) => {
                (console.warn("[claude-suite] session open failed:", v),
                  noticeSource.set("actionFailed"));
              }));
          } catch (error) {
            (console.warn("[claude-suite] session open failed:", error),
              noticeSource.set("actionFailed"));
          }
        },
        toggleSidebar: () => {
          ctx.layout.toggleSidebar();
        },
        canBatchArchive: () => !!archiveService(),
        takeDeleteFailure: () => {
          const message = lastDeleteFailure;
          lastDeleteFailure = null;
          return message;
        },
        applyBatch: async (a, v, r = !1) => {
          if (a === "delete") {
            const outcome = await actions.deleteSession(v);
            if (!outcome?.ok) lastDeleteFailure = outcome?.message || "deleteFailed";
            return outcome?.ok === true;
          }
          const z = hasOwn(batchMethods, a) && batchMethods[a];
          if (!z) return !1;
          try {
            const Y = a === "archive" && !r ? archiveService() : ctx.uiWorkspace;
            if (typeof Y?.[z] != "function") return !1;
            const H = await Y[z](v);
            return H !== !1 && H?.ok !== !1;
          } catch (error) {
            return (
              console.warn("[claude-suite] batch action failed:", a, error),
              !1
            );
          }
        },
        togglePin: async (a, v) => {
          (await actions.applyBatch(v ? "unpin" : "pin", a)) || noticeSource.set("actionFailed");
        },
        archiveSession: async (a) => {
          (await actions.applyBatch("archive", a, !0)) || noticeSource.set("archiveRefused");
        },
        unarchiveSession: async (a) => {
          (await actions.applyBatch("restore", a)) || noticeSource.set("actionFailed");
        },
        forkSession: async (a) => {
          try {
            await ctx.uiWorkspace.forkSession(a);
          } catch (error) {
            (console.warn("[claude-suite] fork failed:", error),
              noticeSource.set("actionFailed"));
          }
        },
        copySessionId: (a) => {
          copyText(a, doc, env.navigator).then((v) => {
            noticeSource.set(v ? "sessionIdCopied" : "sessionIdCopyFailed");
          });
        },
        clearListNotice: () => {
          noticeSource.set(null);
        },
        togglePanel: (a, v) => {
          if (v) return (ctx.layout.selectPanel(null), !0);
          try {
            return (ctx.layout.selectPanel(a), !0);
          } catch (error) {
            return (
              console.warn(
                '[claude-suite] panel "' + a + '" is not available:',
                error,
              ),
              !1
            );
          }
        },
        setSidebarFace: (a) => {
          sidebarFaceSource.set(a);
        },
      };
    return actions;
  }
  return {
    deleteFailureMessage,
    createSidebarActions,
    SIDEBAR_WORKSPACE_MENU,
  };
}
