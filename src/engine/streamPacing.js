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

export function scanFence(state, text) {
  // Commit complete lines only. The current line can still become a closing fence.
  function next(line) {
    const m = /^ {0,3}(\x60{3,}|~{3,})(.*)$/.exec(line.replace(/\r$/, ""));
    const open = state.open;
    if (!m) return open;
    if (open) return m[1].startsWith(open) && !m[2].trim() ? "" : open;
    return m[1][0] === "\x60" && m[2].includes("\x60") ? "" : m[1];
  }
  let end;
  while ((end = text.indexOf("\n", state.offset)) !== -1) {
    state.open = next(text.slice(state.offset, end));
    state.offset = end + 1;
  }
  return !!next(text.slice(state.offset));
}

export function advance(state, now, speed, lag, pressure, segmenter) {
  const {text, reasoning, outside} = state;
  const gap = text.length - state.length;
  if (!gap) return false;
  const interval = outside ? 100 : Math.max(state.code ? 34 + 22 * lag : reasoning ? 25 + 15 * lag : 0, pressure >= 2 ? 40 : pressure ? 24 : 0);
  const elapsed = now - state.last;
  if (elapsed + .5 < interval) return false;
  // Bound delay even when the viewport is catching up. Do not replay a long
  // background backlog. Let the Markdown parser see a single code snapshot.
  if (outside || state.code || gap > 2048) state.length = text.length;
  else {
    const dt = Math.min(48, Math.max(0, now - state.tick));
    state.tick = now;
    const target = 1 - .45 * Math.min(1, Math.max(0, lag));
    state.scale += (target - state.scale) * Math.min(1, dt / (target < state.scale ? 50 : 200));
    state.credit += dt * (.085 * speed * state.scale + gap / 105);
    const count = Math.floor(state.credit);
    if (!count) return false;
    state.credit -= count;
    let end = Math.min(text.length, state.length + count);
    if (end < text.length) {
      const cluster = segmenter.segment(text.slice(state.length)).containing(count - 1);
      end = state.length + cluster.index + cluster.segment.length;
    }
    state.length = end;
  }
  state.last = now;
  if (state.length === text.length) state.credit = 0;
  return true;
}

export function installStreamPacing(host, React, stream, cse, studio, env) {
  if (!React?.useLayoutEffect || !React.useRef || !React.useState || !React.createElement ||
      !env?.requestAnimationFrame || !env.Intl?.Segmenter || !host.slots?.entries) return;
  const segmenter = new env.Intl.Segmenter(undefined, {granularity:"grapheme"});
  if (!segmenter.segment("a").containing) return;
  const doc = env.document;
  const live = new Set();
  let entry, original, wrapper, disposed = false;
  function blocked() {
    return disposed || doc.hidden || studio?.blocked?.("stream") || cse?.enabled?.() === false;
  }
  function stop(state) {
    if (state.timer) env.clearTimeout(state.timer);
    if (state.frame) env.cancelAnimationFrame(state.frame);
    state.frame = 0;
    state.stopped = true;
    state.observer?.disconnect();
    state.unwatch?.();
    if (state.row && activeRows.get(state.row) === state) activeRows.delete(state.row);
    live.delete(state);
  }
  function locate(state, node, part) {
    if (!env.CSS?.escape || !node.key) return;
    const matches = doc.querySelectorAll('[data-chat-node-key="'+env.CSS.escape(String(node.key))+'"]'+
      (part === "response" || part === "reasoning" ? '[data-chat-group-part="'+part+'"]' : ""));
    if (matches.length !== 1) return;
    const row = state.row = matches[0];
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
      const node = props.node, data = node?.data, blocks = data?.blocks;
      const index = Array.isArray(blocks) ? blocks.length - 1 : -1;
      const block = blocks?.[index], text = block?.text;
      const reasoning = block?.kind === "reasoning";
      const enabled = data?.status === "running" && typeof text === "string" &&
        (reasoning || block.kind === "text") &&
        (!props.groupPart || props.groupPart === (reasoning ? "reasoning" : "response")) &&
        !blocked();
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
          locate(state,node,props.groupPart);
        }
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
              if (!state.stopped) state.frame = env.requestAnimationFrame(tick);
            };
            state.timer = env.setTimeout(state.wake, wait - 8);
          } else state.frame = env.requestAnimationFrame(tick);
        }
        function tick(time) {
          if (ref.current !== state || disposed || state.stopped) return;
          state.frame = 0;
          if (blocked()) {state.length=state.text.length;state.redraw();return}
          if (advance(state,time,studio?.speed?.() || 1,stream.followLag?.(state.row) || 0,
              cse?.motion?.pressure?.() || 0,segmenter)) state.redraw();
          if (state.length < state.text.length) schedule();
        }
        schedule();
      });
      React.useLayoutEffect(()=>()=>{if(ref.current) stop(ref.current);ref.current=null},[]);
      return React.createElement(Inner,shown === node ? props : {...props,node:shown});
    };
  }
  function bind() {
    if (disposed) return;
    const rows = host.slots.entries(SLOT).filter(e=>e.options?.key==="assistant-step");
    if (rows.length !== 1 || rows[0] === entry) return;
    const candidate = rows[0], inner = candidate.component;
    const owner = candidate.registrant || candidate.options.registrant;
    if ((owner && !/dsh-client-ui-(chat|conversation)$/.test(owner)) ||
        (typeof inner !== "function" && inner?.$$typeof !== Symbol.for("react.memo"))) return;
    const next = wrap(inner);
    try { candidate.component = next } catch {return}
    if (entry && entry.component === wrapper) entry.component = original;
    entry=candidate; original=inner; wrapper=next;
  }
  let off;
  function flush() {
    if (!blocked()) return;
    for (const state of [...live]) {stop(state);state.redraw()}
  }
  let unsub;
  try {
    doc.addEventListener("visibilitychange",flush);
    unsub = studio?.subscribe?.(flush);
    if (typeof host.on === "function") off = host.on("slots/changed",key=>{if(key===SLOT)bind()});
    bind();
  } catch { dispose(); return }
  return dispose;
  function dispose(){
    if (disposed) return;
    disposed=true;
    doc.removeEventListener("visibilitychange",flush);
    flush();
    if (entry && entry.component === wrapper) entry.component = original;
    if (typeof off === "function") off();
    if (typeof unsub === "function") unsub();
  }
}
