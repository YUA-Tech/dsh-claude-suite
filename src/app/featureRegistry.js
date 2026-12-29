// Each activation owns its disposer, contract watcher and deferred sheet.
// A previous generation can finish after a toggle or even during teardown.
export function createFeatureRegistry({host,env,cse,contracts,toggles,lazy}) {
  function safely(fn) {
    try { fn?.(); } catch {}
  }

  function installDeferred(chunk,key,install) {
    const sheet = chunk.styles?.[key];
    if (!sheet) return install(chunk);
    const scope = cse.resources.scope();
    const node = env.document.createElement("style");
    node.setAttribute("data-cs-deferred",key);
    node.textContent = sheet;
    scope.own(() => node.remove());
    const head = env.document.head;
    head.insertBefore(node,head.querySelector("[data-cs-theme]"));
    const cleanup = install(chunk);
    return () => {
      try { cleanup?.(); } finally { scope.dispose(); }
    };
  }

  function register(name,install,contract,toggle,deferred=false) {
    if (contract) contracts.declare(name,contract);
    const report = error => env.console?.error?.(
      "[claude-suite] " + name + " 加载失败，其余模块继续",error);
    function effect() {
      let current, unwatch, closed = false;
      function apply(on) {
        if (closed) return;
        const previous = current;
        const slot = current = {};
        safely(previous?.stop);
        if (current !== slot) return;
        if (!on) return contracts.off(name);
        let cleanup, detach;
        function release() {
          const fn = cleanup;
          cleanup = null;
          safely(fn);
        }
        slot.stop = () => {
          const fn = detach;
          detach = null;
          safely(fn);
          release();
        };
        function fail(error) {
          if (current !== slot) return;
          slot.stop();
          if (current === slot) contracts.unavailable(name,
            deferred ? "chunk-unavailable" : "error:" + (error?.message ?? error));
          report(error);
        }
        function start(chunk) {
          if (current !== slot) return;
          if (deferred && !chunk) return contracts.unavailable(name,"chunk-unavailable");
          cleanup = cse.resources.transaction(deferred
            ? () => installDeferred(chunk,toggle ?? name,install)
            : install);
          if (current !== slot) return release();
          if (contract) detach = contracts.require(name,{
            onMissing:contract.releaseOnMissing ? release : null,
          });
          if (current !== slot) slot.stop();
        }
        try {
          if (deferred) lazy.afterPaint(cse.frames?.sidebar).then(start).catch(fail);
          else start();
        } catch (error) { fail(error); }
      }
      function stop() {
        if (closed) return;
        closed = true;
        const previous = current;
        current = null;
        safely(unwatch);
        safely(previous?.stop);
      }
      try {
        apply(toggle ? toggles.is(toggle) : true);
        if (toggle) unwatch = toggles.watch(toggle,apply);
      } catch (error) {
        stop();
        report(error);
      }
      return stop;
    }
    try { host.effect(effect,name); } catch (error) { report(error); }
  }
  function gated(ready,name,install,contract,toggle) {
    if (ready) return register(name,install,contract,toggle);
    contracts.declare(name,contract ?? {});
    contracts.unavailable(name,"host-service · " + [
      !host.slots?.register && "slots.register", !host.uiWorkspace && "uiWorkspace",
    ].filter(Boolean).join(", "));
  }
  return {
    registerFeature:register,gated,
    registerLazyFeature:(name,install,contract,toggle) => register(name,install,contract,toggle,true),
  };
}
