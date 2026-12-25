// Preserve the initial paint when the rail remounts. Scan only on a live
// selection change, never during a drag or for an unchanged selection.
export function selectionTransition(state, list, layer, nextId, dragging, motionScale, layoutKey, density, cancel) {
  const previousId = state.id;
  const sameList = state.list === list;
  state.list = list;
  state.id = nextId;
  if (!sameList || !previousId || !list || !layer || !nextId || dragging) {
    cancel();
    return null;
  }
  const scale = motionScale();
  if (!scale) {
    cancel();
    return null;
  }
  if (previousId === nextId) {
    if (state.animation && (!state.node?.isConnected ||
        state.layoutKey !== layoutKey || state.density !== density)) cancel();
    return null;
  }
  let target = null, source = null;
  for (const row of list.children) {
    const attribute = row.getAttribute("data-csb-row");
    if (attribute === nextId) target = row;
    else if (attribute === previousId) source = row;
    if (source && target) break;
  }
  return { target, source, scale };
}
