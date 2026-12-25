import { isAbsolute, normalize } from "node:path";

// Config is public on JsonlSessionPersistence. Never derive the trust boundary
// from the candidate path itself, or guess where another backend stores data.
export function jsonlBackend(store) {
  const root = store?.config?.root;
  if (typeof root !== "string" || !isAbsolute(root) ||
      typeof store.stat !== "function" || typeof store.open !== "function") return null;
  return {
    directoryRoot: normalize(root),
    stat: store.stat.bind(store),
    list: typeof store.list === "function" ? store.list.bind(store) : undefined,
    listChildren: typeof store.listChildren === "function" ? store.listChildren.bind(store) : undefined,
    async lock(id, signal) {
      const handle = await store.open(id, "write", {signal});
      if (!handle || typeof handle.close !== "function") return null;
      if (handle.id !== id || handle.access !== "write") {
        await handle.close();
        return null;
      }
      return { release: () => handle.close() };
    },
  };
}
