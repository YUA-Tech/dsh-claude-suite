// A finished paragraph can be many screens tall. Get its actual size once
// after a following block mounts. Never synchronously measure during React
// commit, or guess how much space to reserve for an unseen paragraph.
const HEIGHT = "data-cs-prose";
export function trackParagraphs(env, root) {
  if (
    !env.ResizeObserver ||
    !env.CSS?.supports?.("contain-intrinsic-block-size", "auto attr(data-cs-prose px)")
  )
    return;
  const tracked = new Set();
  const observer = new env.ResizeObserver((entries) => {
    for (const { target, contentRect } of entries) {
      if (!tracked.has(target)) continue;
      observer.unobserve(target);
      if (target.nextElementSibling && contentRect.height >= 128 && root.contains(target))
        target.setAttribute(HEIGHT, contentRect.height);
      else tracked.delete(target);
    }
  });

  function forget(node) {
    if (!tracked.delete(node)) return;
    observer.unobserve(node);
    node.removeAttribute(HEIGHT);
  }
  function collect(node) {
    if (
      node?.tagName !== "P" ||
      tracked.has(node) ||
      !node.nextElementSibling ||
      node.hasAttribute(HEIGHT) ||
      node.querySelector("a,img,video,svg,math,.katex,button,input,[contenteditable]")
    )
      return;
    tracked.add(node);
    observer.observe(node);
  }
  return {
    update(records) {
      for (const change of records) {
        if (change.type !== "childList") continue;
        // The renderer can replace an entire Markdown container.
        if (!change.target.matches('[class*="_markdown"]')) {
          if (change.target === root && change.removedNodes.length)
            for (const node of tracked) if (!root.contains(node)) forget(node);
          continue;
        }
        for (const node of change.removedNodes) forget(node);
        forget(change.target.lastElementChild);
        collect(change.previousSibling);
        for (const node of change.addedNodes) collect(node);
      }
    },
    dispose() {
      observer.disconnect();
      for (const node of tracked) node.removeAttribute(HEIGHT);
      tracked.clear();
    },
  };
}
