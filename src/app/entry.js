import { bindSurfaceSheets } from "../engine/surfaces.js";

import { CONTRACTS } from "./moduleContracts.js";

// What each feature needs from the host, stated once. A required anchor that
// never shows up leaves the feature degraded instead of half-installed, and the
// settings panel reads the result from `contracts.status()`.
//
// `releaseOnMissing` is reserved for features that cannot do anything without
// their anchor and cannot recover on their own — a decoration whose mount point
// is gone. The stream fade and the usage card keep running: their anchors come
// and go with the conversation, and a deadline that fired during a host boot
// would silently cost the user the one effect they installed the suite for.
// The contracts themselves live in `./moduleContracts.js`, a leaf module with
// no DOM import, so tests assert them by import rather than by slicing source.

// The modules a user can switch off. Each key owns everything its module
// installs: turning it off disposes the module, and the panel reports the
// module as off rather than healthy or broken.
const MODULES = [
  { key: "streamFade", label: "流式渐显", labelEn: "Stream fade", contract: "claude-suite-stream" },
  { key: "serif", label: "衬线排版", labelEn: "Serif typography" },
  { key: "usage", label: "用量账本", labelEn: "Usage ledger", contract: "claude-suite-usage-card" },
  { key: "permissionGlow", label: "权限光效", labelEn: "Permission glow", contract: "claude-suite-permission-glow" },
  { key: "softEdges", label: "柔和边缘", labelEn: "Soft edges" },
  { key: "sidebar", label: "侧边栏增强", labelEn: "Sidebar", contract: "claude-suite-sidebar" },
  { key: "thinking", label: "思考力度矩阵", labelEn: "Thinking matrix", contract: "claude-suite-thinking-dots" },
];
const MODULE_DEFAULTS = Object.freeze(
  Object.fromEntries(MODULES.map((module) => [module.key, true])),
);

export default function initEntry(
  studio,
  ReactModule,
  ReactDOMModule,
  ReactDOMClientModule,
  primitivesModule,
  themeModule,
  commonModule,
  cseModule,
  cssComputeModule,
  domBusModule,
  historyModule,
  spatialModule,
  streamModule,
  detailsModule,
  effortModule,
  preferencesModule,
  greetingsModule,
  tokensModule,
  heroModule,
  lifeModule,
  nativeModule,
  createLazyPersona,
  sidebarModule,
  fontRuntimeModule,
  themeToggleModule,
  contractsModule,
  togglesModule,
  lazy,
  createLazyUsage,
  thinkingModule,
  installContinuity,
  permissionGlow,
  softEdges,
  fontCssPayload = "",
) {
  return (() => {
    const { createCse } = cseModule,
      { createCssComputeCore } = cssComputeModule,
      { createDomBus } = domBusModule,
      { installHistoryLayout } = historyModule,
      { createSpatialCore } = spatialModule,
      { createStreamCore } = streamModule,
      { installClaudeDetails } = detailsModule,
      { installClaudeEffortSlider } = effortModule,
      { installClaudeGreetings } = greetingsModule,
      { installClaudeHero } = heroModule,
      { installClaudeLife } = lifeModule,
      {
        createUsageStore,
        installNativeInput,
        installNativeStreamReveal,
        installNativeUsage,
      } = nativeModule,
      { installCodexSidebar } = sidebarModule,
      { installSuiteStyle, syncFonts } = fontRuntimeModule,
      { installThemeToggle } = themeToggleModule,
      { createMediaRegistry } = commonModule,
      { createPrefsStore } = preferencesModule,
      { createContractCore } = contractsModule,
      { createToggleStore } = togglesModule,
      { claudeTokens } = tokensModule;
    function createSuitePlugin({
      env,
      React,
      ReactDOM,
      ReactDOMClient,
      DshPrimitives,
      css,
      fontsCss = "",
    }) {
      const media = createMediaRegistry(env),
        cssCompute = createCssComputeCore(env, media),
        cse = createCse(env, media),
        spatial = createSpatialCore(env, cse, media),
        domBus = createDomBus(env, cse),
        prefsStore = createPrefsStore(env, cse),
        usageStore = createUsageStore(),
        contracts = createContractCore({ env }),
        toggles = createToggleStore({ env, defaults: MODULE_DEFAULTS }),
        stream = createStreamCore(
          env,
          cse,
          prefsStore.get,
          void 0,
          void 0,
          cssCompute,
          spatial,
        );
      (cse.attachTelemetry("domBus", domBus.snapshot),
        cse.attachTelemetry("css", cssCompute.snapshot),
        cse.attachTelemetry("spatial", spatial.snapshot),
        cse.attachTelemetry("stream", stream.snapshot));
      const services = {
        studio,
        env,
        cse,
        cssCompute,
        spatial,
        stream,
        domBus,
        media,
        prefsStore,
        usageStore,
        contracts,
        toggles,
        modules: MODULES,
        ReactDOM,
        ReactDOMClient,
        DshPrimitives,
      };
      if (__TEST__) {
        window.D = services;
        window.test = {
          ...services,
          fr: window.modules.numbers,
          Gn: window.modules.pose,
        };
      }
      return {
        inject: ["theme", "slots", "layout", "uiWorkspace", "locale", "remote"],
        apply(host) {
          (host.effect(() => {
            const Z = cse.start(host, prefsStore.read(!0).cseMode);
            (cssCompute.start(), spatial.start());
            contracts.declare("claude-suite-stream", CONTRACTS.stream);
            let detach = null,
              stopStreamContract = null;
            const applyStream = (on) => {
              (detach && (detach(), (detach = null)),
                stopStreamContract && (stopStreamContract(), (stopStreamContract = null)));
              if (!on) {
                stream.suspend();
                return contracts.off("claude-suite-stream");
              }
              detach = stream.attach(domBus);
              stopStreamContract = contracts.require("claude-suite-stream");
            };
            applyStream(toggles.is("streamFade"));
            const offStream = toggles.watch("streamFade", applyStream);
            let T = null;
            try {
              typeof host.on == "function" &&
                (T = host.on("theme/change", () =>
                  cssCompute.invalidateExternal(),
                ));
            } catch {}
            return () => {
              try {
                T?.();
              } catch {}
              (offStream(),
                toggles.dispose(),
                lazy?.dispose?.(),
                detach && detach(),
                contracts.releaseAll(),
                stream.dispose(),
                spatial.dispose(),
                cssCompute.dispose(),
                Z(),
                media.dispose());
            };
          }, "claude-suite-engine"),
            host.effect(() => {
              const Z = cse.resources.scope();
              return (
                cse.guard
                  .boundary("theme", () => Z.dispose())
                  .run(() => {
                    if (typeof host.theme?.overrideTokens != "function")
                      throw new Error("Theme contract unavailable");
                    const T = host.theme.overrideTokens(
                      "dsh-claude-suite",
                      claudeTokens,
                    );
                    typeof T == "function" && Z.own(T);
                    let fontDispose = null;
                    const applySerif = (on) => {
                      try {
                        applySerifOnce(on);
                      } catch (error) {
                        env.console?.error?.(
                          "[claude-suite] 衬线排版切换失败，其余模块继续",
                          error,
                        );
                      }
                    };
                    const applySerifOnce = (on) => {
                      (fontDispose && (fontDispose(), (fontDispose = null)),
                        on
                          ? cse.style.removeAttribute(
                              env.document.documentElement,
                              "data-claude-serif",
                            )
                          : cse.style.attribute(
                              env.document.documentElement,
                              "data-claude-serif",
                              "off",
                            ),
                        prefsStore.setVolatilePrefs(
                          on ? {} : { chatFont: "default" },
                        ),
                        prefsStore.apply());
                      if (!on || !fontsCss) return;
                      const fontStyle = env.document.createElement("style");
                      fontStyle.setAttribute("data-cs-fonts", "");
                      const releaseStyle = installSuiteStyle(
                        fontStyle,
                        typeof fontsCss === "function" ? fontsCss() : fontsCss,
                        env,
                      );
                      env.document.head.appendChild(fontStyle);
                      fontDispose = () => {
                        try {
                          releaseStyle?.();
                        } catch {}
                        fontStyle.remove();
                      };
                    };
                    applySerif(toggles.is("serif"));
                    Z.own(
                      toggles.watch("serif", applySerif),
                    );
                    Z.own(() => fontDispose && fontDispose());
                    Z.own(() =>
                      cse.style.removeAttribute(
                        env.document.documentElement,
                        "data-claude-serif",
                      ),
                    );
                    const styleElement = env.document.createElement("style");
                    styleElement.setAttribute("data-cs-theme", "");
                    (Z.own(() => styleElement.remove()),
                      Z.own(installSuiteStyle(styleElement, css, env)),
                      Z.listen(
                        env.document.fonts,
                        "loadingdone",
                        syncFonts(cse, spatial),
                      ),
                      env.document.head.appendChild(styleElement),
                      Z.own(
                        bindSurfaceSheets(styleElement, env.document, domBus, cseModule),
                      ),
                      cssCompute.invalidate());
                  }),
                () => {
                  (Z.dispose(), cssCompute.invalidate());
                }
              );
            }, "claude-suite"));
          // One slot per feature. A slot installs on demand and disposes on
          // demand: a switch flip, or the host tearing the effect down, both end
          // with nothing of the feature left behind.
          const mount = (Z, install, toggle) => {
            const T = (xe) =>
              env.console?.error?.(
                "[claude-suite] " + Z + " 加载失败，其余模块继续",
                xe,
              );
            const body = () => {
              let dispose = null;
              const apply = (on) => {
                if (dispose) {
                  try {
                    dispose();
                  } catch {}
                  dispose = null;
                }
                if (!on) return contracts.off(Z);
                try {
                  dispose = install() ?? null;
                } catch (error) {
                  T(error);
                }
              };
              apply(toggle ? toggles.is(toggle) : true);
              const off = toggle
                ? toggles.watch(toggle, apply)
                : null;
              return () => {
                try {
                  off?.();
                } catch {}
                if (dispose) {
                  try {
                    dispose();
                  } catch {}
                  dispose = null;
                }
              };
            };
            try {
              host.effect(() => {
                try {
                  return body();
                } catch (error) {
                  return (T(error), () => {});
                }
              }, Z);
            } catch (error) {
              T(error);
            }
          };
          const registerFeature = (Z, fe, contract = null, toggle = null) => {
            contract && contracts.declare(Z, contract);
            mount(
              Z,
              () => {
                let dispose = null;
                try {
                  dispose = cse.resources.transaction(fe);
                } catch (error) {
                  contracts.unavailable(Z, "error:" + (error?.message ?? error));
                  throw error;
                }
                const stop = contract
                  ? contracts.require(Z, {
                      onMissing: contract.releaseOnMissing
                        ? () => {
                            try {
                              dispose?.();
                            } catch {}
                          }
                        : null,
                    })
                  : null;
                return () => {
                  try {
                    stop?.();
                  } catch {}
                  try {
                    dispose?.();
                  } catch {}
                };
              },
              toggle,
            );
          };
          // A feature the host cannot serve is recorded as degraded rather than
          // left out without a trace.
          const gated = (ready, Z, fe, contract = null, toggle = null) =>
            ready
              ? registerFeature(Z, fe, contract, toggle)
              : contracts.declare(Z, contract ?? {}) &&
                contracts.unavailable(Z, "host-service · " + [!host.slots?.register && "slots.register", !host.uiWorkspace && "uiWorkspace"].filter(Boolean).join(", "));
          // Features whose code lives in the deferred chunk. The slot owns
          // whatever arrives late, and a chunk that never loads leaves the
          // feature simply absent instead of failing the host.
          const registerLazyFeature = (
            Z,
            fe,
            contract = null,
            toggle = null,
          ) => {
            contract && contracts.declare(Z, contract);
            mount(
              Z,
              () => {
                let cancelled = false,
                  release = null,
                  stop = null;
                lazy
                  .afterPaint()
                  .then((chunk) => {
                    if (cancelled) return;
                    if (!chunk)
                      return contracts.unavailable(Z, "chunk-unavailable");
                    const dispose = cse.resources.transaction(() => {
                      const sheet = chunk.styles?.[toggle ?? Z];
                      if (!sheet) return fe(chunk);
                      // Install before the first feature DOM write. Keep policy and
                      // accessibility overrides in the main theme later in the cascade.
                      const scope = cse.resources.scope();
                      const node = env.document.createElement("style");
                      node.setAttribute("data-cs-deferred", toggle ?? Z);
                      node.textContent = sheet;
                      scope.own(() => node.remove());
                      const head = env.document.head;
                      head.insertBefore(node, head.querySelector("[data-cs-theme]"));
                      const cleanup = fe(chunk);
                      return () => {
                        try { cleanup?.(); } finally { scope.dispose(); }
                      };
                    });
                    if (typeof dispose == "function") release = dispose;
                    contract &&
                      (stop = contracts.require(Z, {
                        onMissing: contract.releaseOnMissing
                          ? () => {
                              try {
                                release?.();
                              } catch {}
                            }
                          : null,
                      }));
                  })
                  .catch((err) => {
                    if (cancelled) return;
                    contracts.unavailable(Z, "chunk-unavailable");
                    env.console?.error?.(
                      "[claude-suite] " + Z + " 延迟加载失败，其余模块继续",
                      err,
                    );
                  });
                return () => {
                  cancelled = true;
                  try {
                    stop?.();
                  } catch {}
                  const dispose = release;
                  release = null;
                  if (typeof dispose == "function") dispose();
                };
              },
              toggle,
            );
          };
          (host.slots &&
            typeof host.slots.inject == "function" &&
            registerFeature("claude-suite-hero", () =>
              installClaudeHero(host, React),
            ),
            registerFeature("claude-suite-studio", () =>
              studio.install({ ...services, locale: host.locale }),
            ),
            registerFeature("claude-suite-life", () =>
              installClaudeLife(services),
            ),
            registerFeature("claude-suite-greetings", () =>
              installClaudeGreetings({ ...services, locale: host.locale }),
            ),
            registerLazyFeature(
              "claude-suite-usage-card",
              (chunk) =>
                createLazyUsage(chunk).installClaudeUsageCard({
                  ...services,
                  locale: host.locale,
                }),
              CONTRACTS.usage,
              "usage",
            ),
            host.slots &&
              typeof host.slots.inject == "function" &&
              (registerFeature(
                "claude-suite-native-usage",
                () => installNativeUsage(host, React, usageStore),
                null,
                "usage",
              ),
              registerFeature("claude-suite-native-input", () =>
                installNativeInput(host, React, usageStore),
              )),
            (typeof host.slots?.entries === "function" || typeof host.slots?.inject === "function") &&
              registerFeature(
                "claude-suite-native-stream-reveal",
                () => installNativeStreamReveal(host, React, stream, cse, studio, env),
                null,
                "streamFade",
              ),
            registerFeature("claude-suite-prefs", () => prefsStore.install()),
            registerFeature("claude-suite-history-layout", () =>
              installHistoryLayout(
                env,
                cse,
                domBus.subscribe,
                prefsStore.get,
                stream,
                spatial,
              ),
            ),
            registerFeature("claude-suite-details", () =>
              installClaudeDetails({
                ...services,
                locale: host.locale,
              }),
            ),
            registerFeature(
              "claude-suite-thinking-dots",
              () => thinkingModule(services),
              CONTRACTS.thinking,
              "thinking",
            ),
            registerFeature("claude-suite-continuity", () =>
              installContinuity(services),
            ),
            typeof permissionGlow == "function" &&
              registerFeature(
                "claude-suite-permission-glow",
                () => permissionGlow(services),
                CONTRACTS.permission,
                "permissionGlow",
              ),
            typeof softEdges == "function" &&
              registerFeature(
                "claude-suite-soft-edges",
                () => softEdges(services),
                null,
                "softEdges",
              ),
            typeof studio?.installSwitchDrag == "function" &&
              registerFeature("claude-suite-switch-drag", () =>
                studio.installSwitchDrag(services),
              ),
            registerFeature("claude-suite-effort-slider", () =>
              installClaudeEffortSlider({...services,host}),
            ),
            registerFeature("claude-suite-theme-toggle", () =>
              installThemeToggle(host, React, services),
            ),
            registerLazyFeature("claude-suite-icon-morph", (chunk) =>
              typeof chunk.installIconMorph == "function"
                ? chunk.installIconMorph(services)
                : null,
            ),
            gated(
              host.slots?.register && host.uiWorkspace,
              "claude-suite-sidebar",
              () => installCodexSidebar(host, React, services),
              CONTRACTS.sidebar,
              "sidebar",
            ),
            host.slots &&
              typeof createLazyPersona == "function" &&
              registerLazyFeature("claude-suite-persona", (chunk) =>
                createLazyPersona(chunk).installClaudePersona(
                  host,
                  React,
                  services,
                ),
              )
          );
          // Warm the chunk on the first idle moment so the panels open instantly.
          typeof lazy?.schedule == "function" && lazy.schedule();
        },
      };
    }
    return {
      createSuitePlugin,
    };
  })().createSuitePlugin({
    env: window,
    React: ReactModule,
    ReactDOM: ReactDOMModule,
    ReactDOMClient: ReactDOMClientModule,
    DshPrimitives: primitivesModule,
    css: themeModule,
    fontsCss: fontCssPayload,
  });
}
