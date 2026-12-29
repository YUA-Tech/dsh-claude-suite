// RC2 sends zero or more batches followed by a single availability frame.
// A page belongs to exactly one query and archive scope. Never persist excerpts.
export async function readSearchPage(service, query, archive, signal, previous, publish, refresh = false) {
  const hits = new Map(previous);
  const request = { query, archived: archive === "hide" ? "exclude" : archive === "only" ? "only" : "include" };
  if (hits.size || refresh) request.continuation = true;
  if (hits.size) Object.assign(request, { expanded: true, seen: [...hits.keys()] });
  for await (const frame of service.searchStream(request, signal)) {
    if (signal.aborted) return;
    if (frame.type === "matches") {
      for (const item of frame.items) hits.set(item.sessionId, item);
      if (!refresh) publish(new Map(hits), "searchBusy");
    } else if (frame.type === "done") {
      const more = frame.hasMore && hits.size > (previous?.size || 0);
      publish(hits, !frame.available ? "searchLocal" : more ? "searchMore" : !frame.complete ? "searchPartial" : "");
      return frame.available && !more && !frame.complete && (frame.progress?.state ?? "indexing") === "indexing";
    }
  }
  if (!signal.aborted) publish(hits, "searchLocal");
}

export function useContentSearch(React, getSessions, text, archive, archivedIds, collapsed) {
  const query = collapsed ? "" : text.trim();
  const scope = React.useMemo(() => ({ query, archive }), [query, archive, archive === "show" ? null : archivedIds]);
  const [page, setPage] = React.useState(null);
  const [result, setResult] = React.useState(null);
  const previous = page?.scope === scope ? page.hits : null;
  React.useEffect(() => {
    if (!query || query.length > 500) {
      setResult(null);
      setPage(null);
      return;
    }
    const service = getSessions?.();
    if (typeof service?.searchStream !== "function") return;
    const controller = new AbortController();
    const publish = (hits, status) => {
      if (!controller.signal.aborted) setResult({ scope, hits, status });
    };
    publish(previous, "searchBusy");
    let retries = 0;
    const run = async () => {
      try {
        const indexing = await readSearchPage(service, query, archive, controller.signal, previous, publish, retries > 0);
        if (indexing && retries < 3 && !controller.signal.aborted) timer = setTimeout(run, 800 * 2 ** retries++);
      } catch {
        if (!retries) publish(previous, "searchLocal");
      }
    };
    let timer = setTimeout(run, previous ? 0 : 150);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [scope, previous, getSessions]);
  if (result?.scope !== scope) return null;
  return { hits: result.hits, status: result.status, more: () => setPage(result) };
}
