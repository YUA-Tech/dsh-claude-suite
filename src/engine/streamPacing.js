import {advance,scanFence} from "./streamTiming.js";
export {advance,scanFence};
import {findChatRow} from "./chatBinding.js";
// Pace only the live suffix. The host owns the full message, parsing and controls.
const SLOT = "conversation.chat.node";
const activeRows = new WeakMap();
export const pacedRow = root => activeRows.get(root?.closest?.("[data-chat-node-key]"));

// A buffered suffix must never delay unrelated host metadata.
function sameFields(a,b,skip) {
  for (const key in a) if (key !== skip && a[key] !== b[key]) return false;
  for (const key in b) if (!(key in a)) return false;
  return true;
}

export function installStreamPacing(host, React, stream, cse, studio, env) {
  const clock = cse?.frames?.stream ?? env;
  if (!React?.useLayoutEffect || !React.useRef || !React.useState || !React.createElement ||
      !clock?.requestAnimationFrame || !env.Intl?.Segmenter || !host.slots?.entries) return;
  const segmenter = new env.Intl.Segmenter(undefined, {granularity:"grapheme"});
  if (!segmenter.segment("a").containing) return;
  const doc = env.document;
  const live = new Set();
  let entry, original, wrapper, disposed = false;
  const wrappers = new WeakMap();
  // Another plugin may wrap our wrapper before we re-take the slot.
  const Paced = React.useContext && React.createContext?.(null);
  function blocked() {
    return disposed || doc.hidden || studio?.blocked?.("stream") || cse?.enabled?.() === false;
  }
  function stop(state) {
    if (state.timer) env.clearTimeout(state.timer);
    if (state.frame) clock.cancelAnimationFrame(state.frame);
    state.frame = 0;
    state.stopped = true;
    detach(state);
    live.delete(state);
  }
  function detach(state) {
    state.observer?.disconnect();
    state.unwatch?.();
    if (state.row && activeRows.get(state.row) === state) activeRows.delete(state.row);
    state.row = state.observer = state.unwatch = null;
    state.outside = false;
  }
  function locate(state, node, part) {
    // The host may mount or replace the row after our first commit.
    if (state.row?.isConnected) return;
    detach(state);
    const row = findChatRow(env,state.session,node.key,part);
    if (!row) return;
    state.row = row;
    activeRows.set(row,state);
    if (part === "reasoning") state.unwatch = stream.watchReasoning?.(row);
    if (env.IntersectionObserver) {
      state.observer = new env.IntersectionObserver(records=>{
        if (state.stopped) return;
        state.outside = !records[records.length-1].isIntersecting;
        if (!state.outside && state.timer) {
          env.clearTimeout(state.timer);
          state.wake();
        }
      },{rootMargin:"96px"});
      state.observer.observe(row);
    }
  }
  function wrap(Inner) {
    return function PacedAssistant(props) {
      const ref = React.useRef(null);
      const [, render] = React.useState(0);
      const outer = Paced && React.useContext(Paced);
      const node = props.node, data = node?.data, blocks = data?.blocks;
      const index = Array.isArray(blocks) ? blocks.length - 1 : -1;
      const block = blocks?.[index], text = block?.text;
      const reasoning = block?.kind === "reasoning";
      const enabled = data?.status === "running" && typeof text === "string" &&
        (reasoning || block.kind === "text") &&
        (!props.groupPart || props.groupPart === (reasoning ? "reasoning" : "response")) &&
        outer !== node.key && !blocked();
      const prev = ref.current;
      const same = enabled && prev && !prev.stopped && prev.key === node.key && prev.session === props.sessionId &&
        prev.step === data.step && prev.index === index && prev.reasoning === reasoning &&
        text.startsWith(prev.text);
      // Never mask a correction, tool transition, interruption or final message.
      let shown = node;
      if (same && prev.length < text.length) {
        // Keep the memoized host row stable while new chunks wait for a frame.
        if (prev.presented === prev.length && prev.view &&
            sameFields(node,prev.view,"data") && sameFields(data,prev.view.data,"blocks") &&
            sameFields(block,prev.view.data.blocks[index],"text") &&
            blocks.every((item,i)=>i===index || prev.view.data.blocks[i]===item))
          shown = prev.view;
        else {
          const copy = blocks.slice();
          copy[index] = {...block, text:text.slice(0,prev.length)};
          shown = {...node,data:{...data,blocks:copy}};
        }
      }
      React.useLayoutEffect(()=>{
        if (!same && prev) {stop(prev);ref.current = null}
        if (!enabled || disposed) return;
        const now = env.performance.now();
        let state = ref.current;
        if (!state) {
          // Do not animate existing history when a running row remounts.
          state = ref.current = {key:node.key,session:props.sessionId,step:data.step,index,reasoning,
            length:text.length,text,offset:0,open:"",last:now,tick:now,credit:0,scale:1,frame:0,
            redraw:()=>render(n=>n+1)};
          live.add(state);
        }
        locate(state,node,props.groupPart);
        state.view = shown;
        state.presented = shown.data.blocks[index].text.length;
        if (state.text !== text || state.code === undefined) {
          const pending = state.length < state.text.length;
          if (!pending) state.tick = now;
          state.text = text;
          // Preserve the pending code snapshot across a closing fence.
          const finishCode = state.open || (pending && state.code);
          state.code = scanFence(state,text) || !!finishCode;
        }
        if (state.frame || state.timer || state.length === text.length) return;
        function schedule() {
          const wait = state.outside && 100 - (env.performance.now() - state.last);
          if (wait > 16) {
            state.wake = () => {
              state.timer = 0;
              if (!state.stopped) state.frame = clock.requestAnimationFrame(tick);
            };
            state.timer = env.setTimeout(state.wake, wait - 8);
          } else state.frame = clock.requestAnimationFrame(tick);
        }
        function tick(time) {
          if (ref.current !== state || disposed || state.stopped) return;
          state.frame = 0;
          if (blocked()) {state.length=state.text.length;state.redraw();return}
          if (advance(state,time,studio?.speed?.() || 1,stream.followLag?.(state.row) || 0,
              stream.frameLoad?.() ?? cse?.load?.() ?? 0,segmenter)) state.redraw();
          if (state.length < state.text.length) schedule();
        }
        schedule();
      });
      React.useLayoutEffect(()=>()=>{if(ref.current) stop(ref.current);ref.current=null},[]);
      const child = React.createElement(Inner,shown === node ? props : {...props,node:shown});
      return Paced ? React.createElement(Paced.Provider,{value:node?.key},child) : child;
    };
  }
  function bind() {
    if (disposed) return;
    const rows = host.slots.entries(SLOT).filter(e=>e.options?.key==="assistant-step");
    if (rows.length !== 1) return;
    const candidate = rows[0], inner = candidate.component;
    // The same entry object can receive a new component.
    if (candidate === entry && inner === wrapper) return;
    const owner = candidate.registrant || candidate.options.registrant;
    if ((owner && !/dsh-client-ui-(chat|conversation)$/.test(owner)) ||
        (typeof inner !== "function" && inner?.$$typeof !== Symbol.for("react.memo"))) return;
    // Someone restoring an earlier wrapper of ours must not stack another.
    const known = wrappers.get(inner), next = known ? inner : wrap(inner);
    try { candidate.component = next } catch {return}
    if (entry && entry.component === wrapper) entry.component = original;
    entry=candidate; original=known || inner; wrapper=next;
    wrappers.set(next,original);
  }
  let off;
  function flush() {
    if (!blocked()) return;
    for (const state of [...live]) {stop(state);state.redraw()}
  }
  let unsub, detachMode;
  try {
    doc.addEventListener("visibilitychange",flush);
    unsub = studio?.subscribe?.(flush);
    detachMode = cse?.onMode?.(flush);
    if (typeof host.on === "function") off = host.on("slots/changed",key=>{if(key===SLOT)bind()});
    bind();
  } catch { dispose(); return }
  return dispose;
  function dispose(){
    if (disposed) return;
    disposed=true;
    doc.removeEventListener("visibilitychange",flush);
    detachMode?.();
    flush();
    if (entry && entry.component === wrapper) entry.component = original;
    if (typeof off === "function") off();
    if (typeof unsub === "function") unsub();
  }
}
