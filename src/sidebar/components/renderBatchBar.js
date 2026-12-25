export function renderBatchBar({
  actions,
  selectMode,
  createElement,
  exitRefs,
  batchBusy,
  translate,
  selectedIds,
  setSelection,
  visibleRows,
  setBatchRequest,
  batchRequest,
  batchLabels,
  canBatch,
  visibleById,
  activeSessionId,
  confirmBatch,
  batchOptions,
  deletionState,
  deletionHint,
}) {
  const canArchiveBatch = actions.canBatchArchive(),
    batchBar = selectMode
      ? createElement(
          "div",
          {
            className: "csb-batch",
            ref: exitRefs.batch,
            "aria-busy": batchBusy,
          },
          createElement(
            "div",
            {
              className: "csb-batch-head",
            },
            createElement(
              "span",
              {
                role: "status",
              },
              translate("selected") + " " + selectedIds.length,
            ),
            createElement(
              "button",
              {
                type: "button",
                disabled: batchBusy,
                onClick: () => {
                  setSelection(new Set(visibleRows.filter((e) => !e.blank).map((e) => e.id)));
                  setBatchRequest(null);
                },
              },
              translate("selectAll"),
            ),
            createElement(
              "button",
              {
                type: "button",
                disabled: batchBusy,
                onClick: () => {
                  setSelection(new Set());
                  setBatchRequest(null);
                },
              },
              translate("clearSelection"),
            ),
          ),
          batchRequest
            ? createElement(
                "div",
                {
                  className: "csb-batch-confirm",
                },
                createElement(
                  "span",
                  null,
                  translate(batchLabels[batchRequest.kind]) +
                    " · " +
                    batchRequest.ids.filter((e) =>
                      canBatch(visibleById.get(e), batchRequest.kind, activeSessionId),
                    ).length +
                    " / " +
                    batchRequest.ids.length +
                    " · " +
                    translate(batchRequest.kind === "delete" ? "confirmBatchDelete" : "confirmBatch"),
                ),
                createElement(
                  "button",
                  {
                    type: "button",
                    onClick: confirmBatch,
                  },
                  translate(batchRequest.kind === "delete" ? "applyBatchDelete" : "applyBatch"),
                ),
                createElement(
                  "button",
                  {
                    type: "button",
                    onClick: () => setBatchRequest(null),
                  },
                  translate("cancelBatch"),
                ),
              )
            : createElement(
                "div",
                {
                  className: "csb-batch-buttons",
                },
                ...batchOptions
                  .filter(([kind]) => kind !== "delete" || deletionState === "enabled")
                  .map(([e, g]) =>
                    createElement(
                      "button",
                      {
                        key: e,
                        type: "button",
                        title:
                          e === "archive" && !canArchiveBatch
                            ? translate("batchArchiveUnavailable")
                            : undefined,
                        disabled:
                          batchBusy ||
                          (e === "archive" && !canArchiveBatch) ||
                          !selectedIds.some((ae) => canBatch(visibleById.get(ae), e, activeSessionId)),
                        onClick: () => {
                          (e === "archive" && !canArchiveBatch) ||
                            setBatchRequest({
                              kind: e,
                              ids: selectedIds.slice(),
                            });
                        },
                      },
                      translate(g),
                    ),
                  ),
                batchBusy
                  ? createElement(
                      "span",
                      {
                        role: "status",
                      },
                      translate("batchBusy"),
                    )
                  : null,
              ),
          deletionState !== "enabled"
            ? createElement("span", { className: "csb-batch-hint", role: "status" }, deletionHint)
            : null,
          canArchiveBatch
            ? null
            : createElement(
                "span",
                {
                  className: "csb-batch-hint",
                },
                translate("batchArchiveUnavailable"),
              ),
        )
      : null;
  return batchBar;
}
