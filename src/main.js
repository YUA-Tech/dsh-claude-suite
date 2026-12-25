import { version } from "../package.json";
import { expandRanges } from "./engine/fontRanges.js";
import studioCss from "./css/studio.css";
import themeCss, { fontsCss as latinFontsCss } from "./css/index.js";
import shards from "suite:han-ranges";
import initCreateStudio from "./features/createStudio.js";
import initGeometry from "./engine/geometry.js";
import initGuard from "./engine/guard.js";
import initContracts from "./engine/contracts.js";
import initToggles from "./engine/toggles.js";
import initCommon from "./engine/common.js";
import initPose from "./engine/pose.js";
import initCompositor from "./engine/compositor.js";
import initLayers from "./engine/layers.js";
import initMotion from "./engine/motion.js";
import initResources from "./engine/resources.js";
import initStyle from "./engine/style.js";
import initCse from "./engine/cse.js";
import initCssom from "./engine/cssom.js";
import initCssCompute from "./engine/cssCompute.js";
import initSelectors from "./engine/selectors.js";
import initDomBus from "./engine/domBus.js";
import initDomIndex from "./engine/domIndex.js";
import initHistory from "./features/history.js";
import initSpatial from "./engine/spatial.js";
import initStream from "./engine/stream.js";
import * as streamFadeModule from "./engine/streamFade.js";
import * as cornerDotsModule from "./engine/cornerDots.js";
import initDetails from "./features/details.js";
import initEffort from "./features/effort.js";
import initPreferences from "./features/preferences.js";
import initGreetings from "./features/greetings.js";
import initTokens from "./features/tokens.js";
import initHero from "./features/hero.js";
import initHome from "./features/home.js";
import initPage from "./features/page.js";
import initPolicy from "./features/policy.js";
import initSurface from "./features/surface.js";
import initLife from "./features/life.js";
import initNative from "./features/native.js";
import initActions from "./sidebar/actions.js";
import initLocale from "./sidebar/locale.js";
import initStorage from "./sidebar/storage.js";
import initIcons from "./sidebar/icons.js";
import initComponents from "./sidebar/components.js";
import initDialogs from "./sidebar/dialogs.js";
import initSidebar from "./sidebar/sidebar.js";
import initFontRuntime from "./engine/fontRuntime.js";
import initThemeToggle from "./features/themeToggle.js";
import initNumbers from "./usage/numbers.js";
import initThinking from "./features/thinking.js";
import initLazy from "./engine/lazy.js";
import lazyChunk from "suite:lazy-chunk";
import initInstallContinuity from "./features/installContinuity.js";
import initPermissionGlow from "./features/permissionGlow.js";
import initSoftEdges from "./features/softEdges.js";
import * as stepFoldModule from "./features/stepFold.js";
import initEntry from "./app/entry.js";
// The host serves the plugin's own files to run this entry, so the deferred
// chunk can also be reached next to it when the suite's own route is missing.
const ENTRY_SRC = (() => {
  try {
    return document.currentScript?.src || "";
  } catch {
    return "";
  }
})();
window.__ModuleLoader__.load({
  id: "dsh-claude-suite",
  factory(Ts) {

    // One loader for the whole entry: features that need the deferred chunk ask
    // it for the payload and stay inert when it never arrives.
    const lazy = initLazy(window, lazyChunk, ENTRY_SRC);
    const faceModule = (r, u, w) =>
      `@font-face{font-family:"Claude Suite Han Serif";src:url("${r}") format("woff2");font-weight:${w};font-style:normal;font-display:swap;size-adjust:94%;ascent-override:100.7%;descent-override:29.8%;line-gap-override:0%;unicode-range:${u}}`;
    let cachedFonts;
    const fontCssPayload = () => cachedFonts ??= shards.subsets
      .map(([subset, data]) => faceModule(shards.prefix + subset + shards.suffix, expandRanges(data), "200 900"))
      .join("") + latinFontsCss;
    const createStudio = initCreateStudio();
    const studio = createStudio();
    const optionalModule = (U) => {
      try {
        return typeof Ts == "function" ? Ts(U) : null;
      } catch {
        return null;
      }
    };
    // DSH may expose a direct export or an ESM namespace. Never bundle
    // a second React instance or let a partial global hide the host module.
    const capable = (mod, method) =>
      typeof mod?.[method] === "function" ? mod :
      typeof mod?.default?.[method] === "function" ? mod.default : null;
    const ReactModule = capable(window.React, "createElement") ||
      capable(optionalModule("react"), "createElement");
    const ReactDOMModule = capable(window.ReactDOM, "createPortal") ||
      capable(optionalModule("react-dom"), "createPortal") || window.ReactDOM;
    const ReactDOMClientModule = capable(window.ReactDOM, "createRoot") ||
      capable(optionalModule("react-dom/client"), "createRoot") ||
      capable(ReactDOMModule, "createRoot");
    const primitivesModule = optionalModule(
      "@deepseek-ai/dsh-client-ui-primitives",
    );
    const themeModule = studioCss + themeCss;
    const geometryModule = initGeometry();
    const guardModule = initGuard();
    const contractsModule = initContracts();
    const togglesModule = initToggles();
    const commonModule = initCommon();
    const poseModule = initPose(commonModule);
    const compositorModule = initCompositor();
    const layersModule = initLayers();
    const motionModule = initMotion(
      studio,
      commonModule,
      poseModule,
      compositorModule,
      layersModule,
    );
    const resourcesModule = initResources();
    const styleModule = initStyle();
    const cseModule = initCse(
      geometryModule,
      guardModule,
      motionModule,
      resourcesModule,
      styleModule,
      version,
    );
    const cssomModule = initCssom();
    const cssComputeModule = initCssCompute(studio, commonModule, cssomModule);
    const selectorsModule = initSelectors(commonModule);
    const domBusModule = initDomBus(cseModule, selectorsModule);
    const domIndexModule = initDomIndex();
    const historyModule = initHistory(
      cseModule,
      selectorsModule,
      domBusModule,
      domIndexModule,
    );
    const spatialModule = initSpatial(commonModule, poseModule);
    const streamModule = initStream(commonModule, cseModule, selectorsModule);
    const detailsModule = initDetails(cseModule, selectorsModule, streamModule);
    const effortModule = initEffort(
      studio,
      commonModule,
      poseModule,
      cseModule,
      selectorsModule,
    );
    const tokensModule = initTokens();
    const preferencesModule = initPreferences(commonModule);
    const greetingsModule = initGreetings(
      cseModule,
      selectorsModule,
      domBusModule,
      preferencesModule,
    );
    const heroModule = initHero(tokensModule);
    const homeModule = initHome(
      studio,
      poseModule,
      cseModule,
      selectorsModule,
      spatialModule,
    );
    const pageModule = initPage(cseModule, selectorsModule);
    const policyModule = initPolicy();
    const sidebarMenuOpeners = new WeakMap();
    const surfaceModule = initSurface(
      studio,
      poseModule,
      cseModule,
      selectorsModule,
      spatialModule,
      sidebarMenuOpeners,
    );
    const lifeModule = initLife(
      cseModule,
      selectorsModule,
      homeModule,
      pageModule,
      policyModule,
      surfaceModule,
    );
    const nativeModule = initNative();
    // Usage and persona settings ship in the deferred chunk so the first-paint
    // entry bundle stays lean and never parses low-frequency panels.
    const createLazyPersona = (chunk) =>
      chunk.initPersona(
        studio,
        commonModule,
        selectorsModule,
        preferencesModule,
      );
    const actionsModule = initActions(commonModule, sidebarMenuOpeners);
    const localeModule = initLocale();
    const storageModule = initStorage();
    const iconsModule = initIcons(storageModule);
    const componentsModule = initComponents(
      studio,
      commonModule,
      poseModule,
      cseModule,
      selectorsModule,
      tokensModule,
      nativeModule,
      actionsModule,
      storageModule,
    );
    const dialogsModule = initDialogs();
    const sidebarModule = initSidebar(
      actionsModule,
      localeModule,
      storageModule,
      iconsModule,
      componentsModule,
      dialogsModule,
    );
    const fontRuntimeModule = initFontRuntime(commonModule);
    const themeToggleModule = initThemeToggle(
      studio,
      commonModule,
      cseModule,
      selectorsModule,
    );
    const numbersModule = initNumbers(studio, poseModule);
    // The ledger is built inside the chunk from the modules the entry bundle
    // already owns, so nothing here has to stay resident for it.
    const createLazyUsage = (chunk) => {
      const ledgerModule = chunk.initLedger(commonModule);
      const calendarModule = chunk.initCalendar(ledgerModule);
      const statsModule = chunk.initStats(
        commonModule,
        ledgerModule,
        calendarModule,
      );
      const blockersModule = chunk.initBlockers(selectorsModule);
      const layoutModule = chunk.initLayout();
      const copyModule = chunk.initCopy(commonModule, ledgerModule);
      return chunk.initUsage(
        studio,
        commonModule,
        poseModule,
        cseModule,
        selectorsModule,
        ledgerModule,
        calendarModule,
        statsModule,
        blockersModule,
        layoutModule,
        numbersModule,
        copyModule,
      );
    };
    const thinkingModule = initThinking(poseModule, cseModule, numbersModule);
    const installContinuity = initInstallContinuity(cseModule);
    const permissionGlow = initPermissionGlow(cseModule);
    const softEdges = initSoftEdges(cseModule);
    if (__TEST__) {
      window.modules = {
        geometry: geometryModule,
        guard: guardModule,
        common: commonModule,
        pose: poseModule,
        compositor: compositorModule,
        layers: layersModule,
        motion: motionModule,
        resources: resourcesModule,
        style: styleModule,
        cse: cseModule,
        cssom: cssomModule,
        cssCompute: cssComputeModule,
        selectors: selectorsModule,
        domBus: domBusModule,
        domIndex: domIndexModule,
        history: historyModule,
        spatial: spatialModule,
        stream: streamModule,
        streamFade: streamFadeModule,
        cornerDots: cornerDotsModule,
        details: detailsModule,
        stepFold: stepFoldModule,
        effort: effortModule,
        preferences: preferencesModule,
        greetings: greetingsModule,
        tokens: tokensModule,
        hero: heroModule,
        home: homeModule,
        page: pageModule,
        policy: policyModule,
        sidebarMenuOpeners: sidebarMenuOpeners,
        surface: surfaceModule,
        life: lifeModule,
        native: nativeModule,
        actions: actionsModule,
        locale: localeModule,
        storage: storageModule,
        icons: iconsModule,
        components: componentsModule,
        dialogs: dialogsModule,
        sidebar: sidebarModule,
        fontRuntime: fontRuntimeModule,
        themeToggle: themeToggleModule,
        numbers: numbersModule,
        thinking: thinkingModule,
        installContinuity: installContinuity,
        permissionGlow: permissionGlow,
        softEdges: softEdges,
        studio,
        theme: fontCssPayload() + themeModule,
      };
      window.tracks = poseModule;
      window.rollTest = numbersModule.createUsageNumberRoll;
    }
    return initEntry(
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
      fontCssPayload,
    );
  },
});
