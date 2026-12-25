// Only this adapter knows the legacy Cordis ownership graph. Never infer
// permission to close from a matching id alone or dispose a whole fiber.
const EFFECT = Symbol.for("cordis.effect");
const ORIGINAL = Symbol.for("cordis.original");

function unique(items, matches) {
  let result;
  for (const item of items) {
    if (!matches(item)) continue;
    if (result !== undefined) return;
    result = item;
  }
  return result;
}

function legacyClose(ctx, {agent, id}) {
  const scope = agent.scope?.rawDispose?.[EFFECT];
  const loop = agent.loopCtx?.fiber;
  if (!scope || !loop) return;
  // Cordis getEffects is read-only and includes the nested scope metadata.
  const metadata = typeof loop.getEffects === "function"
    ? loop.getEffects()
    : Array.from(loop._disposables ?? [], item => item?.[EFFECT]);
  const owned = unique(metadata, meta => meta?.label === 'agentLoop.scope(' + id + ')' &&
    meta.children?.includes?.(scope) === true);
  if (!owned) return;
  const controller = ctx.get?.("sessionController");
  const effects = (controller?.[ORIGINAL] ?? controller)?.ctx?.fiber?._disposables;
  if (!effects?.[Symbol.iterator]) return;
  return unique(effects, effect => effect?.[EFFECT]?.label === 'agentLoop.lifecycle(' + id + ')');
}

// A host integration with an owned close handle can supply a synchronous
// resolver. Its refusal is final, never followed by a legacy retry.
export async function closeIdleSession(ctx, request, resolve = legacyClose) {
  const {agent,session,id,signal} = request;
  const valid = () => !signal?.aborted && !!session && !!agent &&
    agent.id === id && agent.session === session && agent.phase?.kind === "idle" &&
    agent.status !== "running" && ctx.agents.get(id) === agent && ctx.sessions.get(id) === session;
  try {
    if (!valid()) return false;
    const close = resolve(ctx, request);
    if (typeof close !== "function" || !valid()) return false;
    if (await close() === false) return false;
    return !ctx.agents.get(id) && !ctx.sessions.get(id);
  } catch {
    return false;
  }
}
