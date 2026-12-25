import { graphemesIn } from "./streamGraphemes.js";

// One wakeup for all live composer ranges. The host owns text and selection.
export function createInputInk(env, cse, now) {
  const buckets = new Map(), items = new Set();
  let timer = null, frame = 0, due = Infinity;
  function clear() {
    if (timer !== null) env.clearTimeout(timer);
    if (frame) cse.cancel(frame);
    timer = null;
    frame = 0;
    due = Infinity;
    for (const [name, paint] of buckets)
      if (env.CSS.highlights.get(name) === paint) env.CSS.highlights.delete(name);
    items.clear();
    buckets.clear();
  }
  function place(item, stage) {
    const name = "cs-typed-" + stage;
    let paint = buckets.get(name);
    if (!paint) {
      paint = new env.Highlight();
      env.CSS.highlights.set(name,paint);
      buckets.set(name,paint);
    }
    if (paint.size >= 8) return false;
    paint.add(item.range);
    item.paint = paint;
    item.stage = stage;
    return true;
  }
  function wake(at) {
    if (frame || at >= due) return;
    if (timer !== null) env.clearTimeout(timer);
    due = at;
    timer = env.setTimeout(() => {
      timer = null;
      due = Infinity;
      frame = cse.schedule(tick,"mixed");
      if (!frame) clear();
    }, Math.max(0,at-now()));
  }
  function tick() {
    frame = 0;
    const time = now();
    let next = Infinity;
    for (const item of items) {
      const {node,start,text,range,step,born} = item;
      if (!node.isConnected || node.data.slice(start,start+text.length) !== text) {
        item.paint?.delete(range);
        items.delete(item);
        continue;
      }
      const stage = Math.max(item.stage, Math.floor((time-born)/step));
      if (stage >= 3) {
        item.paint?.delete(range);
        items.delete(item);
        continue;
      }
      if (stage !== item.stage) {
        item.paint?.delete(range);
        if (!place(item,stage)) {
          items.delete(item);
          continue;
        }
      }
      next = Math.min(next,born+(stage+1)*step);
    }
    if (items.size) wake(next);
    else clear();
  }
  function remember(node, start, text, step, born) {
    const range = new env.StaticRange({startContainer:node,startOffset:start,endContainer:node,endOffset:start+text.length});
    const item = {node,start,text,range,step,born,stage:-1,paint:null};
    items.add(item);
    if (born <= now()) {
      if (!place(item,0)) { items.delete(item); return; }
      wake(born+step);
    } else wake(born);
  }
  function add(node,start,text,step) {
    if (!(step > 0) || !Number.isFinite(step) || items.size >= 32) return;
    if (text.length <= 1) { remember(node,start,text,step,now()); return; }
    // One input event can carry several graphemes (IME commit, autocomplete,
    // paste of a completion). Give them the left-to-right arrival of typing
    // instead of lighting the whole block on the same frame. The gap is shorter
    // than a fade stage so the block still lands as one gesture.
    const gap = Math.max(6, step * 0.38);
    let offset = 0;
    for (const [from,to] of graphemesIn(node.data,start,start+text.length)) {
      if (items.size >= 32) break;
      remember(node,from,node.data.slice(from,to),step,now()+offset);
      offset += gap;
    }
  }
  return {add,clear};
}
